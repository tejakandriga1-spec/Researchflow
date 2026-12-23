import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errors';
import {
  ActivityLog,
  AgentId,
  AgentStatus,
  LLMProvider,
  ProjectArtifact,
  ResearchProject,
  UserProfile,
} from '../types/research';

function isTransientOfflineError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code === 'unavailable' || msg.includes('the client is offline') || msg.includes('offline');
}

async function withOfflineRetry<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (err) {
    if (!isTransientOfflineError(err)) throw err;
    await enableNetwork(db).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return await op();
  }
}

// Generate safe Firestore document IDs matching ^[a-zA-Z0-9_\-]+$
export function generateSafeId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${ts}-${rand}`;
}

// Truncate strings safely to satisfy blueprint & firestore.rules maxLength guards
function clamp(v: string | undefined, max: number): string {
  return (v || '').trim().slice(0, max);
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  fullName: string,
  photoURL?: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await withOfflineRetry(() => getDoc(ref));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profileData = {
      uid,
      fullName: clamp(fullName || email.split('@')[0] || 'Researcher', 120),
      email: clamp(email, 200),
      photoURL: clamp(photoURL, 500),
      institution: '',
      roleTitle: 'Researcher',
      preferredProvider: 'gemini' as LLMProvider,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await withOfflineRetry(() => setDoc(ref, profileData));
    return profileData as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfile, 'fullName' | 'institution' | 'roleTitle' | 'preferredProvider' | 'photoURL'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.fullName !== undefined) clean.fullName = clamp(patch.fullName, 120) || 'Researcher';
    if (patch.institution !== undefined) clean.institution = clamp(patch.institution, 180);
    if (patch.roleTitle !== undefined) clean.roleTitle = clamp(patch.roleTitle, 120);
    if (patch.photoURL !== undefined) clean.photoURL = clamp(patch.photoURL, 500);
    if (patch.preferredProvider !== undefined) clean.preferredProvider = patch.preferredProvider;
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listUserProjects(uid: string): Promise<ResearchProject[]> {
  const path = 'researchProjects';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ResearchProject);
    // Sort client-side by updatedAt/createdAt descending so no composite index is required
    return items.sort((a, b) => {
      const ta = (a.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const tb = (b.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getProjectById(projectId: string): Promise<ResearchProject | null> {
  const path = `researchProjects/${projectId}`;
  try {
    const snap = await getDoc(doc(db, 'researchProjects', projectId));
    return snap.exists() ? (snap.data() as ResearchProject) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createResearchProject(
  input: Omit<
    ResearchProject,
    'createdAt' | 'updatedAt' | 'progress' | 'paperCount' | 'reportGenerated' | 'revisionCount'
  >
): Promise<ResearchProject> {
  const path = `researchProjects/${input.projectId}`;
  try {
    const docData = {
      projectId: input.projectId,
      ownerId: input.ownerId,
      title: clamp(input.title, 220),
      domain: clamp(input.domain, 100),
      subdomain: clamp(input.subdomain, 120),
      researchQuestion: clamp(input.researchQuestion, 1200),
      description: clamp(input.description, 4000),
      objectives: clamp(input.objectives, 3000),
      researchType: input.researchType,
      researchApproach: input.researchApproach,
      llmProvider: input.llmProvider,
      status: input.status,
      currentStep: clamp(input.currentStep || 'lead', 80),
      progress: 0,
      paperCount: 0,
      hasDataset: Boolean(input.hasDataset),
      datasetName: clamp(input.datasetName, 200),
      datasetRowCount: Math.max(0, Math.min(1000000, Number(input.datasetRowCount || 0))),
      datasetColCount: Math.max(0, Math.min(500, Number(input.datasetColCount || 0))),
      reportGenerated: false,
      revisionCount: 0,
      errorMessage: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'researchProjects', input.projectId), docData);
    return docData as ResearchProject;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProjectStatus(
  projectId: string,
  patch: {
    status?: ResearchProject['status'];
    currentStep?: string;
    progress?: number;
    paperCount?: number;
    hasDataset?: boolean;
    datasetName?: string;
    datasetRowCount?: number;
    datasetColCount?: number;
    reportGenerated?: boolean;
    revisionCount?: number;
    errorMessage?: string;
    llmProvider?: LLMProvider;
  }
): Promise<void> {
  const path = `researchProjects/${projectId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.status !== undefined) clean.status = patch.status;
    if (patch.currentStep !== undefined) clean.currentStep = clamp(patch.currentStep, 80);
    if (patch.progress !== undefined) clean.progress = Math.max(0, Math.min(100, Math.round(patch.progress)));
    if (patch.paperCount !== undefined) clean.paperCount = Math.max(0, Math.min(500, Math.round(patch.paperCount)));
    if (patch.hasDataset !== undefined) clean.hasDataset = Boolean(patch.hasDataset);
    if (patch.datasetName !== undefined) clean.datasetName = clamp(patch.datasetName, 200);
    if (patch.datasetRowCount !== undefined) clean.datasetRowCount = Math.max(0, Number(patch.datasetRowCount));
    if (patch.datasetColCount !== undefined) clean.datasetColCount = Math.max(0, Number(patch.datasetColCount));
    if (patch.reportGenerated !== undefined) clean.reportGenerated = Boolean(patch.reportGenerated);
    if (patch.revisionCount !== undefined) clean.revisionCount = Math.max(0, Math.min(50, Math.round(patch.revisionCount)));
    if (patch.errorMessage !== undefined) clean.errorMessage = clamp(patch.errorMessage, 1000);
    if (patch.llmProvider !== undefined) clean.llmProvider = patch.llmProvider;
    await updateDoc(doc(db, 'researchProjects', projectId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteResearchProject(projectId: string, uid: string): Promise<void> {
  const path = `researchProjects/${projectId}`;
  try {
    // Delete artifacts first so no orphan subcollection documents remain
    const artSnap = await getDocs(
      query(collection(db, 'researchProjects', projectId, 'artifacts'), where('ownerId', '==', uid), limit(20))
    );
    await Promise.all(artSnap.docs.map((d) => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'researchProjects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Recursively converts any JavaScript value into a Firestore-safe structure:
 * - Converts direct nested arrays (array inside array) into `{ __rfNestedArray: true, items: [...] }`
 *   losslessly so LLM-returned 2D arrays can never break `setDoc()`.
 * - Omits `undefined` object properties (unsupported by Firestore).
 * - Converts `NaN` / `Infinity` / `undefined` array entries to `null`.
 */
function sanitizeValueForFirestore(value: unknown, insideArray = false): unknown {
  if (value === undefined) {
    return insideArray ? null : undefined;
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (Array.isArray(value)) {
    const cleanedItems = value.map((item) => sanitizeValueForFirestore(item, true));
    if (insideArray) {
      return { __rfNestedArray: true, items: cleanedItems };
    }
    return cleanedItems;
  }
  if (typeof value === 'object') {
    // Preserve Firestore sentinel / Timestamp objects (e.g. serverTimestamp())
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) continue;
      // Convert legacy correlationMatrix `{ columns: string[], values: number[][] }` to native row maps
      if (
        k === 'correlationMatrix' &&
        v &&
        typeof v === 'object' &&
        Array.isArray((v as { columns?: unknown }).columns) &&
        Array.isArray((v as { values?: unknown }).values) &&
        !Array.isArray((v as { rows?: unknown }).rows)
      ) {
        const cm = v as { columns: string[]; values: unknown[][] };
        out[k] = {
          columns: cm.columns.map((c) => String(c)),
          rows: cm.columns.map((colName, idx) => ({
            column: String(colName),
            values: Array.isArray(cm.values[idx])
              ? cm.values[idx].map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0))
              : [],
          })),
        };
        continue;
      }
      out[k] = sanitizeValueForFirestore(v, false);
    }
    return out;
  }
  return String(value);
}

/**
 * Restores any nested arrays previously wrapped with `{ __rfNestedArray: true, items: [...] }`
 * when loading artifacts back from Firestore.
 */
function restoreValueFromFirestore(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => restoreValueFromFirestore(item));
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const obj = value as Record<string, unknown>;
    if (obj.__rfNestedArray === true && Array.isArray(obj.items)) {
      return obj.items.map((item) => restoreValueFromFirestore(item));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = restoreValueFromFirestore(v);
    }
    return out;
  }
  return value;
}

/**
 * Strict validation gate ensuring zero direct nested arrays remain prior to any Firestore write.
 */
function assertNoNestedArrays(value: unknown, path = 'root', parentIsArray = false): void {
  if (Array.isArray(value)) {
    if (parentIsArray) {
      throw new Error(`Invalid Firestore payload: nested array detected at "${path}".`);
    }
    value.forEach((item, idx) => assertNoNestedArrays(item, `${path}[${idx}]`, true));
    return;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      assertNoNestedArrays(v, `${path}.${k}`, false);
    }
  }
}

// Keep Firestore artifact payloads safely under 900KB and strictly free of nested arrays
function sanitizePayloadForFirestore(payload: Record<string, unknown>): Record<string, unknown> {
  const safeObj = sanitizeValueForFirestore(payload, false) as Record<string, unknown>;
  assertNoNestedArrays(safeObj, 'payload');

  const serialized = JSON.stringify(safeObj);
  if (serialized.length < 750_000) {
    return safeObj;
  }
  // Trim heavy row arrays if dataset is huge while keeping statistics/preview intact
  const copy = JSON.parse(serialized) as Record<string, unknown>;
  if (Array.isArray(copy.cleanedRows)) {
    copy.cleanedRows = copy.cleanedRows.slice(0, 250);
  }
  assertNoNestedArrays(copy, 'payload');
  return copy;
}

export async function saveProjectArtifact(
  projectId: string,
  ownerId: string,
  artifactId: AgentId | 'dataset' | 'workflowLogs',
  agentStatus: AgentStatus,
  summary: string,
  payload: Record<string, unknown>
): Promise<void> {
  const path = `researchProjects/${projectId}/artifacts/${artifactId}`;
  try {
    const safePayload = sanitizePayloadForFirestore(payload);
    const docPayload = {
      artifactId,
      projectId,
      ownerId,
      agentStatus,
      summary: clamp(summary, 4000),
      payload: safePayload,
      updatedAt: serverTimestamp(),
    };
    assertNoNestedArrays(docPayload, path);
    await setDoc(doc(db, 'researchProjects', projectId, 'artifacts', artifactId), docPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadProjectArtifacts(
  projectId: string,
  ownerId: string
): Promise<Record<string, ProjectArtifact>> {
  const path = `researchProjects/${projectId}/artifacts`;
  try {
    const q = query(collection(db, 'researchProjects', projectId, 'artifacts'), where('ownerId', '==', ownerId), limit(20));
    const snap = await getDocs(q);
    const map: Record<string, ProjectArtifact> = {};
    snap.docs.forEach((d) => {
      const raw = d.data() as ProjectArtifact;
      map[d.id] = {
        ...raw,
        payload: raw.payload
          ? (restoreValueFromFirestore(raw.payload) as Record<string, unknown>)
          : undefined,
      };
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logActivity(
  ownerId: string,
  projectId: string,
  projectTitle: string,
  agentName: string,
  action: string,
  status: ActivityLog['status']
): Promise<void> {
  const logId = generateSafeId('log');
  const path = `activityLogs/${logId}`;
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      logId,
      ownerId,
      projectId,
      projectTitle: clamp(projectTitle, 220),
      agentName: clamp(agentName, 80),
      action: clamp(action, 160),
      status,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal warning so logging never interrupts primary research workflow
    console.warn('Activity log write skipped:', path, err);
  }
}

export async function listUserActivity(uid: string): Promise<ActivityLog[]> {
  const path = 'activityLogs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ActivityLog);
    return items.sort((a, b) => {
      const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
