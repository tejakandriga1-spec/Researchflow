import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Calculator,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  GitBranch,
  Image as ImageIcon,
  Info,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Target,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  AgentId,
  AGENTS_METADATA,
  AgentStatus,
  CriticOutput,
  DataOutput,
  DatasetStore,
  ExperimentOutput,
  ExperimentResultItem,
  HypothesisItem,
  HypothesisOutput,
  LeadOutput,
  LiteratureOutput,
  PaperFigure,
  PaperRecord,
  ProjectArtifact,
  ReportOutput,
  ResearchProject,
  StatisticalTestType,
  WorkflowLogEntry,
} from '../types/research';
import {
  loadProjectArtifacts,
  logActivity,
  saveProjectArtifact,
  updateProjectStatus,
} from '../firebase/researchStore';
import {
  analyzeDataset,
  applyMultipleTestingAndPairingAudit,
  buildGroundedReportValidation,
  createNoDatasetOutput,
  runStatisticalTest,
  validateAndAlignHypotheses,
} from '../utils/statsEngine';
import { parseDatasetFile } from '../utils/datasetParser';
import { exportReportToDOCX, exportReportToPDF } from '../utils/reportExporter';
import { WorkflowGraph } from './WorkflowGraph';

interface ResearchWorkspaceProps {
  project: ResearchProject;
  ownerId: string;
  initialDataset?: DatasetStore | null;
  autoStart?: boolean;
  onBack: () => void;
  onProjectUpdated: (patch: Partial<ResearchProject>) => void;
  onActivityLogged: () => void;
}

type WorkspaceTab = 'graph' | AgentId | 'logs';

const STATISTICAL_TESTS: StatisticalTestType[] = [
  'Independent T-test',
  'Paired T-test',
  'Chi-square Test',
  'ANOVA',
  'Pearson Correlation',
  'Spearman Correlation',
  'Linear Regression',
];

const EXP_BAR_PALETTE = [
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#6366F1',
  '#14B8A6',
  '#F97316',
  '#A855F7',
];

function getExpBarColor(index: number): string {
  if (index < EXP_BAR_PALETTE.length) return EXP_BAR_PALETTE[index];
  const hue = Math.round((index * 137.508) % 360);
  return `hsl(${hue}, 76%, 52%)`;
}

async function callAgentApi(agentId: AgentId, provider: string, context: Record<string, unknown>) {
  const res = await fetch('/api/agents/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agentId, provider, context }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Server error (${res.status}) while running ${agentId} agent.`);
  }
  return (await res.json()) as {
    agentId: AgentId;
    output: Record<string, unknown>;
    providerUsed?: string;
    fallbackNotice?: string;
  };
}

export function ResearchWorkspace({
  project,
  ownerId,
  initialDataset,
  autoStart,
  onBack,
  onProjectUpdated,
  onActivityLogged,
}: ResearchWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('graph');
  const [loadingArtifacts, setLoadingArtifacts] = useState(true);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [runningAgent, setRunningAgent] = useState<AgentId | null>(null);
  const [workflowError, setWorkflowError] = useState<string | null>(null);

  const [statuses, setStatuses] = useState<Record<AgentId, AgentStatus>>({
    lead: 'idle',
    literature: 'idle',
    data: 'idle',
    hypothesis: 'idle',
    experiment: 'idle',
    critic: 'idle',
    report: 'idle',
  });

  const [leadOut, setLeadOut] = useState<LeadOutput | null>(null);
  const [litOut, setLitOut] = useState<LiteratureOutput | null>(null);
  const [dataOut, setDataOut] = useState<DataOutput | null>(null);
  const [datasetStore, setDatasetStore] = useState<DatasetStore | null>(initialDataset || null);
  const [hypOut, setHypOut] = useState<HypothesisOutput | null>(null);
  const [expOut, setExpOut] = useState<ExperimentOutput | null>(null);
  const [criticOut, setCriticOut] = useState<CriticOutput | null>(null);
  const [reportOut, setReportOut] = useState<ReportOutput | null>(null);
  const [logs, setLogs] = useState<WorkflowLogEntry[]>([]);
  const [revisionTriggered, setRevisionTriggered] = useState(false);
  const [progress, setProgress] = useState<number>(project.progress || 0);

  // Interactive custom statistical experiment form
  const [customTest, setCustomTest] = useState<StatisticalTestType>('Pearson Correlation');
  const [customX, setCustomX] = useState('');
  const [customY, setCustomY] = useState('');
  const [exportingDocx, setExportingDocx] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [loadingFigures, setLoadingFigures] = useState(false);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const autoStartedRef = useRef(false);
  const confettiTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (confettiTimerRef.current) window.clearTimeout(confettiTimerRef.current);
    };
  }, []);

  const fetchLiteratureFigures = useCallback(async (papers: PaperRecord[], query: string): Promise<Record<string, PaperFigure | null>> => {
    if (!papers.length) return {};
    try {
      const r = await fetch('/api/literature/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          papers: papers.map((p) => ({ id: p.id, title: p.title })),
          query,
        }),
      });
      if (!r.ok) return {};
      const data = (await r.json()) as { figuresByPaperId?: Record<string, PaperFigure | null> };
      return data.figuresByPaperId || {};
    } catch {
      return {};
    }
  }, []);

  const appendLog = useCallback((agent: string, level: WorkflowLogEntry['level'], message: string) => {
    const entry: WorkflowLogEntry = {
      timestamp: new Date().toLocaleTimeString(),
      agent,
      level,
      message,
    };
    setLogs((prev) => [...prev, entry]);
    return entry;
  }, []);

  const setAgentStatus = useCallback((agentId: AgentId, status: AgentStatus) => {
    setStatuses((prev) => ({ ...prev, [agentId]: status }));
  }, []);

  // Load persisted artifacts from Firestore
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingArtifacts(true);
      try {
        const map = await loadProjectArtifacts(project.projectId, ownerId);
        if (!active) return;
        const nextStatuses: Record<AgentId, AgentStatus> = {
          lead: 'idle',
          literature: 'idle',
          data: 'idle',
          hypothesis: 'idle',
          experiment: 'idle',
          critic: 'idle',
          report: 'idle',
        };
        const apply = (id: AgentId, art?: ProjectArtifact) => {
          if (!art) return;
          nextStatuses[id] = art.agentStatus;
        };
        apply('lead', map.lead);
        apply('literature', map.literature);
        apply('data', map.data);
        apply('hypothesis', map.hypothesis);
        apply('experiment', map.experiment);
        apply('critic', map.critic);
        apply('report', map.report);
        setStatuses(nextStatuses);

        if (map.lead?.payload) setLeadOut(map.lead.payload as unknown as LeadOutput);
        if (map.literature?.payload) setLitOut(map.literature.payload as unknown as LiteratureOutput);
        if (map.data?.payload) setDataOut(map.data.payload as unknown as DataOutput);
        if (map.dataset?.payload && !initialDataset) {
          setDatasetStore(map.dataset.payload as unknown as DatasetStore);
        }
        if (map.hypothesis?.payload) setHypOut(map.hypothesis.payload as unknown as HypothesisOutput);
        if (map.experiment?.payload) setExpOut(map.experiment.payload as unknown as ExperimentOutput);
        if (map.critic?.payload) {
          const c = map.critic.payload as unknown as CriticOutput;
          setCriticOut(c);
          if (c.reviewStatus === 'Needs Revision') setRevisionTriggered(true);
        }
        if (map.report?.payload) setReportOut(map.report.payload as unknown as ReportOutput);
        if (map.workflowLogs?.payload && Array.isArray((map.workflowLogs.payload as { entries?: WorkflowLogEntry[] }).entries)) {
          setLogs((map.workflowLogs.payload as { entries: WorkflowLogEntry[] }).entries);
        }
      } catch (err) {
        if (active) setWorkflowError(err instanceof Error ? err.message : 'Unable to load project artifacts.');
      } finally {
        if (active) setLoadingArtifacts(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [project.projectId, ownerId, initialDataset]);

  // Execute full coordinated 7-agent workflow (with parallel Literature + Data fan-out & Critic conditional revision!)
  const runFullWorkflow = useCallback(async () => {
    setWorkflowError(null);
    setRunningPipeline(true);
    setRevisionTriggered(false);
    setShowCelebration(false);
    setShowConfetti(false);
    const localLogs: WorkflowLogEntry[] = [];
    const pushLog = (agent: string, level: WorkflowLogEntry['level'], message: string) => {
      const e = appendLog(agent, level, message);
      localLogs.push(e);
    };

    const projectPayload = {
      title: project.title,
      domain: project.domain,
      subdomain: project.subdomain,
      researchQuestion: project.researchQuestion,
      description: project.description,
      objectives: project.objectives,
      researchType: project.researchType,
      researchApproach: project.researchApproach,
    };

    const buildDataSummaryPayload = (d: DataOutput) => ({
      fileName: d.fileName,
      sourceType: d.sourceType,
      hasDataset: d.hasDataset !== false && d.sourceType !== 'none' && d.rowCount > 0,
      rowCount: d.rowCount,
      originalRowCount: d.originalRowCount,
      duplicateCount: d.duplicateCount,
      totalMissingBefore: d.totalMissingBefore,
      overview: d.overview,
      numericColumns: d.numericColumns,
      categoricalColumns: d.categoricalColumns,
      excludedIdentifierColumns: d.excludedIdentifierColumns || [],
      constantColumns: d.constantColumns || [],
      suitabilityAssessment: d.suitabilityAssessment || 'Not available',
      columnStats: d.columnStats.slice(0, 12),
    });

    const enforceReportGrounding = (
      candidate: ReportOutput,
      d: DataOutput,
      exps: ExperimentResultItem[]
    ): ReportOutput => {
      const sanitized: ReportOutput = {
        ...candidate,
        title: String(candidate.title || project.title),
        datasetDescription: candidate.datasetDescription || (d.hasDataset !== false && d.rowCount > 0 ? `File: "${d.fileName}" (n = ${d.rowCount}). ${d.overview}` : 'Not available — no dataset uploaded.'),
      };
      // Guard against LLM accidentally emitting "undefined" or "0 dataset records" when real rows exist
      const hasRealData = d.hasDataset !== false && d.sourceType !== 'none' && d.rowCount > 0;
      if (hasRealData) {
        for (const key of ['abstract', 'datasetDescription', 'discussion', 'conclusion', 'limitations'] as const) {
          const val = String(sanitized[key] || '');
          sanitized[key] = val
            .replace(/\b0\s+(?:dataset\s+)?(?:records|rows)\b/gi, `${d.rowCount} records`)
            .replace(/\bFile:\s*undefined\b/gi, `File: "${d.fileName}"`)
            .replace(/\bundefined\b/gi, 'Not available');
        }
        if (!sanitized.datasetDescription.includes(d.fileName)) {
          sanitized.datasetDescription = `File: "${d.fileName}" (n = ${d.rowCount}). ${sanitized.datasetDescription}`;
        }
      }
      const validationReport = buildGroundedReportValidation(sanitized, d, exps, projectPayload);
      return { ...sanitized, validationReport };
    };

    try {
      await updateProjectStatus(project.projectId, { status: 'running', currentStep: 'lead', progress: 8, errorMessage: '' });
      onProjectUpdated({ status: 'running', currentStep: 'lead', progress: 8, errorMessage: '' });
      setProgress(8);

      // 1. RESEARCH LEAD AGENT
      setAgentStatus('lead', 'running');
      pushLog('Research Lead Agent', 'info', 'Analyzing research problem and generating coordinated workflow plan...');
      const leadRes = await callAgentApi('lead', project.llmProvider, { project: projectPayload });
      const leadData = { ...(leadRes.output as unknown as LeadOutput), providerUsed: leadRes.providerUsed, fallbackNotice: leadRes.fallbackNotice };
      setLeadOut(leadData);
      setAgentStatus('lead', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'lead', 'completed', leadData.researchSummary, leadData as unknown as Record<string, unknown>);
      await logActivity(ownerId, project.projectId, project.title, 'Research Lead Agent', 'Generated research plan', 'success');
      pushLog('Research Lead Agent', 'success', `Research plan finalized (${leadRes.providerUsed || 'Server'}). Dispatching Literature & Data agents in parallel.`);
      setProgress(22);
      await updateProjectStatus(project.projectId, { currentStep: 'literature + data', progress: 22 });

      // 2. PARALLEL EXECUTION: LITERATURE AGENT + DATA AGENT
      setAgentStatus('literature', 'running');
      setAgentStatus('data', 'running');
      pushLog('Literature Agent', 'info', 'Querying OpenAlex, Crossref, and Semantic Scholar APIs for real scholarly works...');

      const hasUploadedDataset = Boolean(datasetStore && datasetStore.sourceType !== 'none' && datasetStore.cleanedRows.length > 0);
      let cleanedDataset: DatasetStore | null = null;
      let computedDataOut: DataOutput;
      if (hasUploadedDataset && datasetStore) {
        pushLog('Data Agent', 'info', `Inspecting dataset "${datasetStore.fileName}" non-destructively...`);
        const analyzed = analyzeDataset(datasetStore, projectPayload);
        computedDataOut = analyzed.output;
        cleanedDataset = analyzed.cleanedDataset;
        setDatasetStore(cleanedDataset);
      } else {
        pushLog('Data Agent', 'warning', 'No dataset uploaded; skipping synthetic data fabrication and empirical statistical tests.');
        computedDataOut = createNoDatasetOutput(projectPayload);
      }

      const searchQuery = `${project.researchQuestion || project.title} ${project.domain}`.slice(0, 140);
      const dataSummaryForAgents = buildDataSummaryPayload(computedDataOut);

      const fetchLiterature = async (q: string) => {
        const r = await fetch('/api/literature/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, limit: 8 }),
        });
        if (!r.ok) throw new Error(`Literature search failed (HTTP ${r.status})`);
        return (await r.json()) as {
          queryUsed: string;
          papers: PaperRecord[];
          sourcesQueried: string[];
          sourceErrors: string[];
        };
      };

      const [litApiResInit, dataAiRes] = await Promise.all([
        fetchLiterature(searchQuery),
        callAgentApi('data', project.llmProvider, {
          project: projectPayload,
          leadPlan: leadData,
          dataSummary: {
            ...dataSummaryForAgents,
            correlationMatrix: computedDataOut.correlationMatrix,
          },
        }),
      ]);
      let litApiRes = litApiResInit;

      const buildLitOutput = async (apiRes: typeof litApiResInit): Promise<LiteratureOutput> => {
        const [litSynth, figuresMap] = await Promise.all([
          callAgentApi('literature', project.llmProvider, {
            project: projectPayload,
            leadPlan: leadData,
            papers: apiRes.papers,
          }),
          fetchLiteratureFigures(apiRes.papers, project.researchQuestion || apiRes.queryUsed),
        ]);
        const synthPayload = litSynth.output as Record<string, unknown>;
        const detailsMap = new Map<string, { summary?: string; objectives?: string; methodology?: string; findings?: string; relevance?: string }>();
        if (Array.isArray(synthPayload.paperSummaries)) {
          synthPayload.paperSummaries.forEach((s) => {
            const obj = s as { id?: string; summary?: string; objectives?: string; methodology?: string; findings?: string; relevance?: string };
            if (obj.id) detailsMap.set(obj.id, obj);
          });
        }
        const enriched: PaperRecord[] = apiRes.papers.map((p) => {
          const det = detailsMap.get(p.id);
          return {
            ...p,
            aiSummary: det?.summary || (p.abstract && p.abstract !== 'Not available' ? p.abstract.slice(0, 220) : 'Not available'),
            objectives: det?.objectives || undefined,
            methodology: det?.methodology || undefined,
            findings: det?.findings || undefined,
            relevance: det?.relevance || undefined,
            figure: figuresMap[p.id] ?? null,
          };
        });
        return {
          queryUsed: apiRes.queryUsed,
          papers: enriched,
          sourcesQueried: apiRes.sourcesQueried,
          sourceErrors: apiRes.sourceErrors,
          literatureReview: String(synthPayload.literatureReview || 'Not available'),
          commonFindings: Array.isArray(synthPayload.commonFindings) ? (synthPayload.commonFindings as string[]) : [],
          methodologyComparison: String(synthPayload.methodologyComparison || 'Not available'),
          researchGaps: Array.isArray(synthPayload.researchGaps) ? (synthPayload.researchGaps as string[]) : [],
          limitationsOfExistingWork: Array.isArray(synthPayload.limitationsOfExistingWork) ? (synthPayload.limitationsOfExistingWork as string[]) : [],
          providerUsed: litSynth.providerUsed,
          fallbackNotice: litSynth.fallbackNotice,
        };
      };

      let finalLitOut = await buildLitOutput(litApiRes);
      setLitOut(finalLitOut);
      setAgentStatus('literature', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'literature', 'completed', `Retrieved ${finalLitOut.papers.length} real scholarly papers`, finalLitOut as unknown as Record<string, unknown>);
      pushLog('Literature Agent', 'success', `Retrieved ${finalLitOut.papers.length} unique papers across ${litApiRes.sourcesQueried.join(', ')}.`);

      const finalDataOut: DataOutput = {
        ...computedDataOut,
        aiInterpretation: String((dataAiRes.output as { aiInterpretation?: string }).aiInterpretation || ''),
        providerUsed: dataAiRes.providerUsed,
      };
      setDataOut(finalDataOut);
      setAgentStatus('data', 'completed');
      if (cleanedDataset) {
        await saveProjectArtifact(project.projectId, ownerId, 'dataset', 'completed', cleanedDataset.fileName, cleanedDataset as unknown as Record<string, unknown>);
      }
      await saveProjectArtifact(project.projectId, ownerId, 'data', 'completed', finalDataOut.overview, finalDataOut as unknown as Record<string, unknown>);
      pushLog('Data Agent', hasUploadedDataset ? 'success' : 'warning', finalDataOut.overview);

      await logActivity(
        ownerId,
        project.projectId,
        project.title,
        'Literature & Data Agents',
        hasUploadedDataset ? `Fetched ${finalLitOut.papers.length} papers, analyzed ${finalDataOut.rowCount} rows` : `Fetched ${finalLitOut.papers.length} papers, no dataset uploaded`,
        'success'
      );
      setProgress(52);
      await updateProjectStatus(project.projectId, {
        currentStep: 'hypothesis',
        progress: 52,
        paperCount: finalLitOut.papers.length,
        hasDataset: Boolean(cleanedDataset),
        ...(cleanedDataset
          ? {
              datasetName: cleanedDataset.fileName,
              datasetRowCount: cleanedDataset.rowCount,
              datasetColCount: cleanedDataset.colCount,
            }
          : {}),
      });
      onProjectUpdated({
        paperCount: finalLitOut.papers.length,
        hasDataset: Boolean(cleanedDataset),
        ...(cleanedDataset
          ? {
              datasetName: cleanedDataset.fileName,
              datasetRowCount: cleanedDataset.rowCount,
              datasetColCount: cleanedDataset.colCount,
            }
          : {}),
        progress: 52,
      });

      const fullDataSummary = buildDataSummaryPayload(finalDataOut);
      const workingRows = cleanedDataset?.cleanedRows || [];

      const runHypothesisAndExperiments = async (forceOfflineRetry = false) => {
        setAgentStatus('hypothesis', 'running');
        pushLog('Hypothesis Agent', 'info', forceOfflineRetry ? 'Revising hypotheses strictly against non-identifier dataset columns...' : 'Formulating testable H0/H1 hypotheses linked to actual dataset columns...');
        const hypRes = await callAgentApi('hypothesis', forceOfflineRetry ? 'offline' : project.llmProvider, {
          project: projectPayload,
          leadPlan: leadData,
          papers: finalLitOut.papers,
          dataSummary: fullDataSummary,
        });
        const rawHypOut = hypRes.output as unknown as HypothesisOutput;
        const rawList: HypothesisItem[] = Array.isArray(rawHypOut.hypotheses) ? rawHypOut.hypotheses : [];
        const { hypotheses: alignedHyps, alignmentNotes } = validateAndAlignHypotheses(
          rawList,
          workingRows,
          finalDataOut,
          projectPayload
        );
        const mappingNote = [rawHypOut.variableMappingNotes || '', ...alignmentNotes].filter(Boolean).join(' ');
        const nextHypOut: HypothesisOutput = {
          hypotheses: alignedHyps,
          variableMappingNotes: mappingNote || 'Not available',
          providerUsed: hypRes.providerUsed,
          fallbackNotice: hypRes.fallbackNotice,
        };
        setHypOut(nextHypOut);
        setAgentStatus('hypothesis', 'completed');
        await saveProjectArtifact(project.projectId, ownerId, 'hypothesis', 'completed', `Formulated ${alignedHyps.length} hypotheses`, nextHypOut as unknown as Record<string, unknown>);
        pushLog('Hypothesis Agent', 'success', `Prepared ${alignedHyps.length} aligned hypothesis/hypotheses.`);
        setProgress(66);
        await updateProjectStatus(project.projectId, { currentStep: 'experiment', progress: 66 });

        setAgentStatus('experiment', 'running');
        pushLog('Experiment Agent', 'info', workingRows.length > 0 ? 'Executing exact statistical calculations strictly on hypothesis-specified columns...' : 'No uploaded dataset; marking statistical tests unavailable.');
        const rawExperiments: ExperimentResultItem[] = alignedHyps.map((h) =>
          runStatisticalTest(workingRows, finalDataOut, h)
        );
        const audited = applyMultipleTestingAndPairingAudit(rawExperiments);
        const expAiRes = await callAgentApi('experiment', project.llmProvider, {
          experiments: audited.experiments.map((e) => ({
            id: e.id,
            hypothesisId: e.hypothesisId,
            testType: e.testType,
            variablesUsed: e.variablesUsed,
            statisticName: e.statisticName,
            testStatistic: e.testStatistic,
            pValue: e.pValue,
            sampleSize: e.sampleSize,
            isSignificant: e.isSignificant,
            decision: e.decision,
            evidencePairKey: e.evidencePairKey,
            adjustedPValueHolm: e.adjustedPValueHolm,
            nonIndependentWith: e.nonIndependentWith,
          })),
        });
        const nextExpOut: ExperimentOutput = {
          experiments: audited.experiments,
          overallSummary: String((expAiRes.output as { overallSummary?: string }).overallSummary || audited.multipleTestingNote),
          independentTestsCount: audited.independentTestsCount,
          significantTestsCount: audited.significantTestsCount,
          significantIndependentCount: audited.significantIndependentCount,
          multipleTestingNote: audited.multipleTestingNote,
          providerUsed: expAiRes.providerUsed,
        };
        setExpOut(nextExpOut);
        setAgentStatus('experiment', 'completed');
        await saveProjectArtifact(project.projectId, ownerId, 'experiment', 'completed', nextExpOut.overallSummary, nextExpOut as unknown as Record<string, unknown>);
        pushLog('Experiment Agent', 'success', `Completed ${audited.experiments.length} test(s) (${audited.independentTestsCount} independent variable pair(s)).`);
        if (audited.pairedWarnings.length > 0) {
          pushLog('Experiment Agent', 'warning', audited.pairedWarnings[0]);
        }
        return { hypOut: nextHypOut, expOut: nextExpOut };
      };

      // 3 & 4. HYPOTHESIS AGENT -> EXPERIMENT AGENT
      let { hypOut: finalHypOut, expOut: finalExpOut } = await runHypothesisAndExperiments(false);
      await logActivity(ownerId, project.projectId, project.title, 'Experiment Agent', `Executed ${finalExpOut.experiments.length} statistical tests`, 'success');
      setProgress(80);
      await updateProjectStatus(project.projectId, { currentStep: 'critic', progress: 80 });

      // 5. CRITIC AGENT (Objective quality audit + bounded 1-cycle revision loop)
      const runCriticAudit = async (hOut: HypothesisOutput, eOut: ExperimentOutput, lOut: LiteratureOutput): Promise<CriticOutput> => {
        setAgentStatus('critic', 'running');
        pushLog('Critic Agent', 'info', 'Auditing methodology, identifier exclusion, variable alignment, p-values, multiple testing, and causal claims...');
        const criticRes = await callAgentApi('critic', project.llmProvider, {
          project: projectPayload,
          leadPlan: leadData,
          papers: lOut.papers,
          dataSummary: fullDataSummary,
          hypotheses: hOut.hypotheses,
          experiments: eOut.experiments,
        });
        return {
          ...(criticRes.output as unknown as CriticOutput),
          providerUsed: criticRes.providerUsed,
          fallbackNotice: criticRes.fallbackNotice,
        };
      };

      let finalCriticOut = await runCriticAudit(finalHypOut, finalExpOut, finalLitOut);
      let revisionCount = 0;

      if (finalCriticOut.reviewStatus === 'Needs Revision') {
        const targets = finalCriticOut.revisionTargets || [];
        const canRetryLit = targets.includes('literature') && finalLitOut.papers.length === 0;
        const canRetryHypExp = (targets.includes('hypothesis') || targets.includes('experiment')) && workingRows.length > 0;

        if (canRetryLit || canRetryHypExp) {
          revisionCount = 1;
          setRevisionTriggered(true);
          setAgentStatus('critic', 'needs_revision');
          pushLog('Critic Agent', 'warning', `Revision cycle 1 triggered for: ${targets.join(', ')}.`);

          if (canRetryLit) {
            try {
              const broaderQuery = project.domain || project.title.split(' ').slice(0, 4).join(' ');
              litApiRes = await fetchLiterature(broaderQuery);
              if (litApiRes.papers.length > 0) {
                finalLitOut = await buildLitOutput(litApiRes);
                setLitOut(finalLitOut);
                await saveProjectArtifact(project.projectId, ownerId, 'literature', 'completed', `Revised: retrieved ${finalLitOut.papers.length} papers`, finalLitOut as unknown as Record<string, unknown>);
              }
            } catch {
              pushLog('Literature Agent', 'warning', 'Broader literature retry did not return additional papers.');
            }
          }

          if (canRetryHypExp) {
            const retried = await runHypothesisAndExperiments(true);
            finalHypOut = retried.hypOut;
            finalExpOut = retried.expOut;
          }

          // Re-run Critic once after bounded revision
          finalCriticOut = await runCriticAudit(finalHypOut, finalExpOut, finalLitOut);
        }
      }

      setCriticOut(finalCriticOut);
      if (finalCriticOut.reviewStatus === 'Needs Revision') {
        setRevisionTriggered(true);
        setAgentStatus('critic', 'needs_revision');
        pushLog('Critic Agent', 'warning', `Flagged ${finalCriticOut.identifiedIssues?.length || 0} issue(s); review required.`);
      } else {
        setAgentStatus('critic', 'completed');
        pushLog('Critic Agent', 'success', `Audit status: ${finalCriticOut.reviewStatus}.`);
      }
      await saveProjectArtifact(project.projectId, ownerId, 'critic', finalCriticOut.reviewStatus === 'Needs Revision' ? 'needs_revision' : 'completed', finalCriticOut.qualitySummary, finalCriticOut as unknown as Record<string, unknown>);
      setProgress(90);
      await updateProjectStatus(project.projectId, { currentStep: 'report', progress: 90, revisionCount });

      // 6. REPORT AGENT (grounded 15-section structured manuscript with pre-report consistency guard)
      setAgentStatus('report', 'running');
      pushLog('Report Agent', 'info', 'Compiling 15-section scientific research report with verified dataset metadata and references...');
      const repRes = await callAgentApi('report', project.llmProvider, {
        project: projectPayload,
        leadPlan: leadData,
        papers: finalLitOut.papers,
        dataSummary: fullDataSummary,
        hypotheses: finalHypOut.hypotheses,
        experiments: finalExpOut.experiments,
        critic: finalCriticOut,
      });
      const references = finalLitOut.papers.map((p, idx) => ({
        index: idx + 1,
        citation: `${p.authors.join(', ')} (${p.year ?? 'n.d.'}). ${p.title}. ${p.venue}.`,
        url: p.url,
        doi: p.doi,
      }));
      const rawReportOut: ReportOutput = {
        ...(repRes.output as unknown as Omit<ReportOutput, 'generatedAtIso' | 'references'>),
        title: String((repRes.output as { title?: string }).title || project.title),
        generatedAtIso: new Date().toISOString(),
        references,
        providerUsed: repRes.providerUsed,
        fallbackNotice: repRes.fallbackNotice,
      };
      const finalReportOut = enforceReportGrounding(rawReportOut, finalDataOut, finalExpOut.experiments);
      setReportOut(finalReportOut);
      setAgentStatus('report', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'report', 'completed', finalReportOut.abstract.slice(0, 300), finalReportOut as unknown as Record<string, unknown>);
      await saveProjectArtifact(project.projectId, ownerId, 'workflowLogs', 'completed', `${localLogs.length + 1} workflow log entries`, { entries: localLogs });

      const finalProjStatus = finalCriticOut.reviewStatus === 'Needs Revision' ? 'needs_revision' : 'completed';
      await updateProjectStatus(project.projectId, {
        status: finalProjStatus,
        currentStep: 'report',
        progress: 100,
        reportGenerated: true,
        paperCount: finalLitOut.papers.length,
        revisionCount,
      });
      onProjectUpdated({ status: finalProjStatus, currentStep: 'report', progress: 100, reportGenerated: true, paperCount: finalLitOut.papers.length, revisionCount });
      await logActivity(ownerId, project.projectId, project.title, 'Report Agent', 'Compiled final scientific report', 'success');
      pushLog('Report Agent', finalReportOut.validationReport?.passed ? 'success' : 'warning', `Final 15-section research report ready (consistency checks: ${finalReportOut.validationReport?.passed ? 'passed' : 'review warnings'}).`);
      setProgress(100);
      onActivityLogged();
      if (finalProjStatus === 'completed') {
        setShowCelebration(true);
        setShowConfetti(true);
        if (confettiTimerRef.current) window.clearTimeout(confettiTimerRef.current);
        confettiTimerRef.current = window.setTimeout(() => setShowConfetti(false), 4200);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workflow execution failed.';
      setShowCelebration(false);
      setShowConfetti(false);
      setWorkflowError(msg);
      pushLog('Orchestrator', 'error', msg);
      await updateProjectStatus(project.projectId, { status: 'failed', errorMessage: msg });
      onProjectUpdated({ status: 'failed', errorMessage: msg });
      await logActivity(ownerId, project.projectId, project.title, 'Workflow', 'Execution failed', 'error');
      onActivityLogged();
    } finally {
      setRunningPipeline(false);
    }
  }, [project, ownerId, datasetStore, appendLog, setAgentStatus, onProjectUpdated, onActivityLogged, fetchLiteratureFigures]);

  // Auto-start when user arrives right after clicking "Create Research"
  useEffect(() => {
    if (autoStart && !loadingArtifacts && !autoStartedRef.current && !runningPipeline) {
      autoStartedRef.current = true;
      runFullWorkflow();
    }
  }, [autoStart, loadingArtifacts, runningPipeline, runFullWorkflow]);

  // Allow replacing dataset inside workspace
  const handleUploadNewDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWorkflowError(null);
    try {
      const parsed = await parseDatasetFile(file);
      const { output: nextDataOut, cleanedDataset } = analyzeDataset(parsed, {
        title: project.title,
        domain: project.domain,
        researchQuestion: project.researchQuestion,
        description: project.description,
        objectives: project.objectives,
        researchType: project.researchType,
        researchApproach: project.researchApproach,
      });
      setDatasetStore(cleanedDataset);
      setDataOut(nextDataOut);
      setAgentStatus('data', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'dataset', 'completed', cleanedDataset.fileName, cleanedDataset as unknown as Record<string, unknown>);
      await saveProjectArtifact(project.projectId, ownerId, 'data', 'completed', nextDataOut.overview, nextDataOut as unknown as Record<string, unknown>);
      await updateProjectStatus(project.projectId, {
        hasDataset: true,
        datasetName: cleanedDataset.fileName,
        datasetRowCount: cleanedDataset.rowCount,
        datasetColCount: cleanedDataset.colCount,
      });
      onProjectUpdated({
        hasDataset: true,
        datasetName: cleanedDataset.fileName,
        datasetRowCount: cleanedDataset.rowCount,
        datasetColCount: cleanedDataset.colCount,
      });
      appendLog('Data Agent', 'success', `Uploaded and processed "${parsed.fileName}" (${parsed.rowCount} rows). Re-run full workflow to refresh hypotheses, p-values, and report.`);
    } catch (err) {
      setWorkflowError(err instanceof Error ? err.message : 'Dataset upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  // Interactive custom statistical experiment execution on cleaned dataset
  const handleRunCustomTest = async () => {
    if (!datasetStore || !dataOut || dataOut.hasDataset === false || dataOut.sourceType === 'none') return;
    const xCol = customX || dataOut.numericColumns[0] || dataOut.categoricalColumns[0] || '';
    const yCol = customY || dataOut.numericColumns[1] || dataOut.numericColumns[0] || '';
    const fakeHyp: HypothesisItem = {
      id: `C${(expOut?.experiments.length || 0) + 1}`,
      title: `Custom ${customTest}: ${xCol} vs ${yCol}`,
      statement: `User-configured ${customTest} testing ${xCol} against ${yCol}.`,
      nullHypothesis: 'H0: No statistically significant effect/association.',
      alternativeHypothesis: 'H1: A statistically significant effect/association exists.',
      independentVariable: xCol,
      dependentVariable: yCol,
      expectedRelationship: 'Empirical relationship check',
      recommendedTest: customTest,
      reasoning: 'Interactive researcher-triggered test on cleaned dataset.',
      testable: true,
    };
    const res = runStatisticalTest(datasetStore.cleanedRows, dataOut, fakeHyp, customTest, { x: xCol, y: yCol, groupCol: xCol });
    const audited = applyMultipleTestingAndPairingAudit([res, ...(expOut?.experiments || [])]);
    const nextOut: ExperimentOutput = {
      experiments: audited.experiments,
      overallSummary: `Updated with custom ${customTest} (${res.statisticName} = ${res.testStatistic}, p = ${res.pValue}, decision: ${res.decision}).`,
      independentTestsCount: audited.independentTestsCount,
      significantTestsCount: audited.significantTestsCount,
      significantIndependentCount: audited.significantIndependentCount,
      multipleTestingNote: audited.multipleTestingNote,
      providerUsed: 'Exact TypeScript Statistical Engine',
    };
    setExpOut(nextOut);
    await saveProjectArtifact(project.projectId, ownerId, 'experiment', 'completed', nextOut.overallSummary, nextOut as unknown as Record<string, unknown>);
    appendLog('Experiment Agent', 'success', `Executed custom ${customTest}: ${res.statisticName} = ${res.testStatistic}, p = ${res.pValue} (${res.decision}).`);
  };

  // Regenerate final report independently
  const handleRegenerateReport = async () => {
    setRunningAgent('report');
    setAgentStatus('report', 'running');
    try {
      const papers = litOut?.papers || [];
      const activeData = dataOut || createNoDatasetOutput({
        title: project.title,
        domain: project.domain,
        researchQuestion: project.researchQuestion,
      });
      const structuredSummary = {
        fileName: activeData.fileName,
        sourceType: activeData.sourceType,
        hasDataset: activeData.hasDataset !== false && activeData.sourceType !== 'none' && activeData.rowCount > 0,
        rowCount: activeData.rowCount,
        originalRowCount: activeData.originalRowCount,
        duplicateCount: activeData.duplicateCount,
        totalMissingBefore: activeData.totalMissingBefore,
        overview: activeData.overview,
        numericColumns: activeData.numericColumns,
        categoricalColumns: activeData.categoricalColumns,
        excludedIdentifierColumns: activeData.excludedIdentifierColumns || [],
        constantColumns: activeData.constantColumns || [],
        suitabilityAssessment: activeData.suitabilityAssessment || 'Not available',
        columnStats: activeData.columnStats.slice(0, 12),
      };
      const projCtx = {
        title: project.title,
        domain: project.domain,
        subdomain: project.subdomain,
        researchQuestion: project.researchQuestion,
        description: project.description,
        objectives: project.objectives,
        researchType: project.researchType,
        researchApproach: project.researchApproach,
      };
      const repRes = await callAgentApi('report', project.llmProvider, {
        project: projCtx,
        leadPlan: leadOut,
        papers,
        dataSummary: structuredSummary,
        hypotheses: hypOut?.hypotheses || [],
        experiments: expOut?.experiments || [],
        critic: criticOut,
      });
      const references = papers.map((p, idx) => ({
        index: idx + 1,
        citation: `${p.authors.join(', ')} (${p.year ?? 'n.d.'}). ${p.title}. ${p.venue}.`,
        url: p.url,
        doi: p.doi,
      }));
      const rawNextRep: ReportOutput = {
        ...(repRes.output as unknown as Omit<ReportOutput, 'generatedAtIso' | 'references'>),
        title: String((repRes.output as { title?: string }).title || project.title),
        generatedAtIso: new Date().toISOString(),
        references,
        providerUsed: repRes.providerUsed,
        fallbackNotice: repRes.fallbackNotice,
      };
      const nextRep: ReportOutput = {
        ...rawNextRep,
        validationReport: buildGroundedReportValidation(rawNextRep, activeData, expOut?.experiments || [], projCtx),
      };
      setReportOut(nextRep);
      setAgentStatus('report', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'report', 'completed', nextRep.abstract.slice(0, 300), nextRep as unknown as Record<string, unknown>);
      await updateProjectStatus(project.projectId, { reportGenerated: true });
      onProjectUpdated({ reportGenerated: true });
      await logActivity(ownerId, project.projectId, project.title, 'Report Agent', 'Regenerated report', 'success');
      appendLog('Report Agent', 'success', 'Report regenerated from latest verified artifacts.');
    } catch (err) {
      setWorkflowError(err instanceof Error ? err.message : 'Report regeneration failed.');
      setAgentStatus('report', 'failed');
    } finally {
      setRunningAgent(null);
    }
  };

  const handleDownloadDOCX = async () => {
    if (!reportOut) return;
    setExportingDocx(true);
    try {
      await exportReportToDOCX(project, reportOut);
      await logActivity(ownerId, project.projectId, project.title, 'Report Agent', 'Exported DOCX report', 'info');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleLoadReferenceFigures = async () => {
    if (!litOut || !litOut.papers.length) return;
    setLoadingFigures(true);
    try {
      const figuresMap = await fetchLiteratureFigures(litOut.papers, project.researchQuestion || litOut.queryUsed);
      const updatedPapers = litOut.papers.map((p) => ({
        ...p,
        figure: figuresMap[p.id] ?? p.figure ?? null,
      }));
      const updatedLit: LiteratureOutput = { ...litOut, papers: updatedPapers };
      setLitOut(updatedLit);
      setBrokenImageIds({});
      await saveProjectArtifact(
        project.projectId,
        ownerId,
        'literature',
        'completed',
        `Retrieved ${updatedLit.papers.length} real scholarly papers`,
        updatedLit as unknown as Record<string, unknown>
      );
    } finally {
      setLoadingFigures(false);
    }
  };

  const completedCount = useMemo(
    () => Object.values(statuses).filter((s) => s === 'completed' || s === 'needs_revision').length,
    [statuses]
  );

  const corrColor = (val: number) => {
    if (val >= 0.7) return 'bg-[#1D4ED8] text-white';
    if (val >= 0.35) return 'bg-blue-100 dark:bg-sky-900/60 text-[#0F2747] dark:text-sky-100';
    if (val <= -0.7) return 'bg-amber-600 text-white';
    if (val <= -0.35) return 'bg-amber-100 dark:bg-amber-900/50 text-amber-950 dark:text-amber-100';
    return 'bg-slate-100 dark:bg-[#060911] text-slate-600 dark:text-slate-300';
  };

  return (
    <div className="space-y-6">
      {/* Top workspace header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-5 no-print">
        <div className="space-y-2 min-w-0">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </button>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0F2747] dark:text-white">
            {project.title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{project.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{project.researchType}</span>
            <span aria-hidden="true">·</span>
            <span>{project.researchApproach}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-semibold text-[#1D4ED8] dark:text-[#38BDF8]">{completedCount}/7 agents done</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase">{project.llmProvider}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            disabled={runningPipeline}
            onClick={runFullWorkflow}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-lg shadow-sm transition-colors whitespace-nowrap"
          >
            {runningPipeline ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {runningPipeline ? 'Running Workflow…' : completedCount > 0 ? 'Re-run Full Workflow' : 'Run 7-Agent Workflow'}
          </button>
          {reportOut && (
            <button
              onClick={() => exportReportToPDF(project, reportOut)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD5E1] dark:border-[#1E293B] bg-white dark:bg-[#0D131F] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs sm:text-sm font-medium rounded-lg text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export PDF
            </button>
          )}
        </div>
      </div>

      {/* Linear workflow progress indicator (enlarged workflow typography) */}
      <div className="space-y-2 no-print">
        <div className="flex items-center justify-between text-sm sm:text-[15px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
          <span className="font-semibold">
            Workflow Execution Progress
            {runningPipeline && (
              <span className="ml-2.5 text-xs sm:text-sm font-medium text-[#1D4ED8] dark:text-[#38BDF8]">
                · Agents Running Live…
              </span>
            )}
          </span>
          <span className="font-bold text-[#0F2747] dark:text-white">{progress}%</span>
        </div>
        <div className="h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#1D4ED8] via-[#0891B2] to-[#0D9488] transition-[width] duration-300 rounded-full"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Subtle Celebration Banner — strictly triggered ONLY on genuine 7-agent successful completion */}
      {showCelebration && !workflowError && (
        <div className="relative overflow-hidden rounded-xl border border-teal-400/40 bg-gradient-to-r from-[#0F2747] via-[#1D4ED8] to-[#0D9488] px-5 py-4 text-white shadow-lg rf-celebration-in no-print">
          {showConfetti && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {Array.from({ length: 24 }).map((_, i) => {
                const palette = ['#38BDF8', '#2DD4BF', '#1D4ED8', '#FBBF24', '#FFFFFF', '#60A5FA'];
                const leftPct = 4 + ((i * 19) % 92);
                const driftX = (i % 2 === 0 ? 1 : -1) * (12 + ((i * 7) % 34));
                const delay = ((i * 0.09) % 0.85).toFixed(2);
                const dur = (2.1 + (i % 4) * 0.45).toFixed(2);
                return (
                  <span
                    key={i}
                    className="absolute top-0 w-2 h-2.5 rounded-[2px] rf-confetti-piece"
                    style={
                      {
                        left: `${leftPct}%`,
                        backgroundColor: palette[i % palette.length],
                        '--rf-drift-x': `${driftX}px`,
                        '--rf-delay': `${delay}s`,
                        '--rf-dur': `${dur}s`,
                      } as React.CSSProperties
                    }
                  />
                );
              })}
            </div>
          )}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0 rf-badge-pop">
                <Sparkles className="w-5 h-5 text-teal-200" />
              </div>
              <div>
                <div className="font-display text-base sm:text-lg font-bold tracking-tight">
                  Research Workflow Completed Successfully!
                </div>
                <p className="text-xs sm:text-sm text-sky-100/90">
                  All seven agents finished and verified your findings. Review individual outputs or export your PDF/DOCX report.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setShowCelebration(false);
                setShowConfetti(false);
              }}
              aria-label="Dismiss completion banner"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {workflowError && (
        <div className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-200">
          {workflowError}
        </div>
      )}

      {/* Workspace Tabs (slightly larger workflow tab labels) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#E2E8F0] dark:border-[#1E293B] no-print">
        {[
          { id: 'graph' as WorkspaceTab, label: 'Workflow Graph' },
          ...AGENTS_METADATA.map((a) => ({ id: a.id as WorkspaceTab, label: `0${a.order}. ${a.shortName}` })),
          { id: 'logs' as WorkspaceTab, label: 'Execution Logs' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-[13px] font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-sky-950/30 text-[#1D4ED8] dark:border-[#38BDF8] dark:text-[#38BDF8]'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingArtifacts ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8]" />
          Loading saved workspace artifacts...
        </div>
      ) : (
        <div className="space-y-6">
          {/* TAB: WORKFLOW GRAPH (Diagram + Agent Information & Live Logs cleanly below) */}
          {activeTab === 'graph' && (
            <div className="space-y-8 pb-12">
              {/* 7-Agent Collaborative Workflow Diagram */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="font-display text-sm sm:text-base font-bold text-[#0F2747] dark:text-white">
                    7-Agent Collaborative Workflow Diagram
                  </span>
                  <span className="text-xs sm:text-[13px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {completedCount}/7 completed · Click any agent node to inspect
                  </span>
                </div>
                <WorkflowGraph
                  statuses={statuses}
                  revisionTriggered={revisionTriggered}
                  onSelectAgent={(id) => setActiveTab(id)}
                />
              </div>

              {/* Agent Information placed cleanly below the workflow */}
              <div className="space-y-6">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-sm sm:text-base font-bold text-[#0F2747] dark:text-white">
                    Agent Information & Specialization
                  </h2>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Click any agent to open outputs
                  </span>
                </div>

                {/* 7 Agent Overview Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {AGENTS_METADATA.map((agent) => {
                  const st = statuses[agent.id];
                  const statusText =
                    st === 'running'
                      ? 'Active'
                      : st === 'idle'
                        ? 'Pending'
                        : st === 'needs_revision'
                          ? 'Needs Revision'
                          : st.charAt(0).toUpperCase() + st.slice(1);
                  return (
                    <button
                      key={agent.id}
                      onClick={() => setActiveTab(agent.id)}
                      className={`text-left bg-white dark:bg-[#0D131F] border rounded-xl p-4 sm:p-5 transition-all hover:shadow-md ${
                        st === 'running'
                          ? 'border-[#1D4ED8] dark:border-[#38BDF8] ring-2 ring-blue-500/20 shadow-sm'
                          : st === 'completed'
                            ? 'border-[#0D9488]/60 dark:border-teal-500/50'
                            : st === 'failed'
                              ? 'border-red-400'
                              : st === 'needs_revision'
                                ? 'border-amber-400'
                                : 'border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1D4ED8] dark:hover:border-[#38BDF8]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono mb-2">
                        <span style={{ color: agent.accentHex }} className="font-bold">
                          STEP 0{agent.order}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            st === 'running'
                              ? 'text-[#1D4ED8] dark:text-[#38BDF8]'
                              : st === 'completed'
                                ? 'text-[#0D9488] dark:text-teal-300'
                                : st === 'failed'
                                  ? 'text-red-600 dark:text-red-400'
                                  : st === 'needs_revision'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {st === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {st === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {statusText}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <img
                          src="/assets/aistudio/image_10032d9b.png"
                          alt=""
                          className="w-5 h-5 object-contain shrink-0"
                        />
                        <div className="font-display text-base font-bold text-[#0F2747] dark:text-white leading-snug truncate">
                          {agent.name}
                        </div>
                      </div>
                      <div className="text-[13px] text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2 leading-relaxed">
                        {agent.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Inline Execution Logs below agent cards */}
              <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0F2747] dark:text-white">
                    Live Execution Logs
                  </h2>
                  <span className="text-xs sm:text-[13px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {logs.length} event{logs.length === 1 ? '' : 's'}
                  </span>
                </div>
                {logs.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Click &quot;Run 7-Agent Workflow&quot; to start live execution. Events will appear here during live agent execution.
                  </p>
                ) : (
                  <div className="font-mono text-[13px] divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {logs.map((entry, idx) => (
                      <div key={idx} className="py-2.5 flex flex-wrap gap-x-3 gap-y-1">
                        <span className="text-slate-400 tabular-nums">{entry.timestamp}</span>
                        <span className="font-bold text-[#0891B2] dark:text-[#38BDF8]">{entry.agent}</span>
                        <span
                          className={
                            entry.level === 'error'
                              ? 'text-red-500'
                              : entry.level === 'warning'
                                ? 'text-amber-500'
                                : 'text-slate-700 dark:text-slate-200'
                          }
                        >
                          {entry.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

          {/* TAB: 01. RESEARCH LEAD */}
          {activeTab === 'lead' && (
            <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-6 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#0F2747] dark:text-white">01. Research Lead Agent</h2>
                <span className="text-xs font-mono text-[#1D4ED8] dark:text-[#38BDF8] font-semibold">Structured Research Plan</span>
              </div>
              {!leadOut ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">Run the workflow to generate the structured research plan and task assignments.</p>
              ) : (
                <>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Research Summary</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{leadOut.researchSummary}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Recommended Methodology</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{leadOut.recommendedMethodology}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Refined Objectives</h3>
                    <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                      {leadOut.refinedObjectives.map((obj, i) => <li key={i}>{obj}</li>)}
                    </ul>
                  </div>
                  <div className="overflow-x-auto">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Structured Research Plan</h3>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-slate-500 font-mono">
                          <th className="py-2 pr-4">Phase</th>
                          <th className="py-2 pr-4">Objective</th>
                          <th className="py-2 pr-4">Assigned Agent</th>
                          <th className="py-2">Deliverable</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                        {leadOut.researchPlan.map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pr-4 font-mono font-medium text-[#1D4ED8] dark:text-[#38BDF8] whitespace-nowrap">{row.phase}</td>
                            <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-200">{row.objective}</td>
                            <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.assignedAgent}</td>
                            <td className="py-2.5 text-slate-500 dark:text-slate-400">{row.deliverable}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: 02. LITERATURE AGENT (Balanced Textual Details + Genuine Wikimedia Commons Scientific Images) */}
          {activeTab === 'literature' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0F2747] dark:text-white">02. Literature Agent</h2>
                    {litOut && (
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {litOut.papers.length} real papers · Query: &quot;{litOut.queryUsed}&quot;
                      </p>
                    )}
                  </div>
                  {litOut && litOut.papers.length > 0 && (
                    <button
                      disabled={loadingFigures}
                      onClick={handleLoadReferenceFigures}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD5E1] dark:border-[#1E293B] bg-white dark:bg-[#060911] hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60"
                    >
                      {loadingFigures ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8]" /> : <ImageIcon className="w-3.5 h-3.5 text-[#0891B2] dark:text-[#38BDF8]" />}
                      {loadingFigures ? 'Loading Figures…' : 'Load Reference Figures'}
                    </button>
                  )}
                </div>
                {!litOut ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">Run the workflow to retrieve real peer-reviewed literature from scholarly APIs.</p>
                ) : (
                  <>
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-[#0891B2] dark:text-[#38BDF8] mb-1.5">Literature Review Synthesis</h3>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{litOut.literatureReview}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400 mb-2">Research Gaps Identified</h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                          {litOut.researchGaps.map((g, i) => <li key={i}>{g}</li>)}
                        </ul>
                      </div>
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-[#0D9488] dark:text-teal-400 mb-2">Common Findings</h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                          {litOut.commonFindings.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    </div>
                    {litOut.methodologyComparison && (
                      <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Methodology Comparison</h3>
                        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{litOut.methodologyComparison}</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {litOut && litOut.papers.length > 0 && (
                <div className="space-y-4">
                  {litOut.papers.map((p, idx) => {
                    const hasAbs = Boolean(p.abstract && p.abstract !== 'Not available');
                    const sentences = hasAbs
                      ? p.abstract.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20)
                      : [];
                    const objMatch = sentences.find((s) => /\b(aim|aims|aimed|objective|objectives|purpose|investigat|examin|evaluat|explor|assess|propos|study seeks|designed to|goal)\w*/i.test(s));
                    const methodRe = /\b(method|approach|dataset|sample|survey|experiment|regression|model|algorithm|framework|analysis|trial|conducted|participants|questionnaire|statistical)\w*/i;
                    const methodMatch = sentences.find((s) => s !== objMatch && methodRe.test(s)) || sentences.find((s) => methodRe.test(s));
                    const findingRe = /\b(result|finding|show|demonstrat|suggest|indicat|reveal|improv|significant|conclud|outperform|found that|observed)\w*/i;
                    const findingMatch = sentences.find((s) => s !== methodMatch && s !== objMatch && findingRe.test(s)) || sentences.find((s) => findingRe.test(s));
                    const objectivesText = p.objectives || objMatch || 'Not available in indexed abstract.';
                    const methodologyText = p.methodology || methodMatch || 'Not available in indexed abstract.';
                    const findingsText = p.findings || findingMatch || 'Not available in indexed abstract.';
                    const relevanceText =
                      p.relevance ||
                      `Retrieved for "${project.title}" (${project.domain}) matching scholarly search terms from your research question.`;
                    const showFigure = Boolean(p.figure && p.figure.thumbUrl && !brokenImageIds[p.id]);
                    const doiHref = p.doi
                      ? p.doi.startsWith('http')
                        ? p.doi
                        : `https://doi.org/${p.doi.replace(/^doi:\s*/i, '')}`
                      : '';

                    return (
                      <article
                        key={p.id}
                        className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5 sm:p-6 shadow-xs"
                      >
                        <div className={`grid grid-cols-1 gap-6 ${showFigure ? 'lg:grid-cols-12' : ''}`}>
                          {/* Left: Structured Textual Research Information */}
                          <div className={`space-y-3 min-w-0 ${showFigure ? 'lg:col-span-8' : ''}`}>
                            <div className="flex items-start justify-between gap-4">
                              <h4 className="font-display text-base font-bold text-[#0F2747] dark:text-white leading-snug">
                                [{idx + 1}] {p.title}
                              </h4>
                              <div className="flex items-center gap-2 shrink-0">
                                {doiHref && (
                                  <a
                                    href={doiHref}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                                  >
                                    DOI
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                {p.url && (
                                  <a
                                    href={p.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md text-[#1D4ED8] dark:text-[#38BDF8] hover:bg-blue-50 dark:hover:bg-sky-950/40 transition-colors"
                                  >
                                    Source
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>

                            <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">{p.authors.join(', ')}</span>
                              {' · '}
                              <span className="font-mono">{p.year ?? 'n.d.'}</span>
                              {' · '}
                              <span>{p.venue}</span>
                              {' · '}
                              <span className="font-mono tabular-nums text-[#0891B2] dark:text-[#38BDF8] font-semibold">{p.citationCount} citations</span>
                              {' · '}
                              <span>{p.source}</span>
                              {p.doi && (
                                <>
                                  {' · '}
                                  <span className="font-mono text-slate-600 dark:text-slate-300">DOI: {p.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')}</span>
                                </>
                              )}
                            </div>

                            <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400 block mb-0.5">Abstract</span>
                              {hasAbs ? p.abstract : (p.aiSummary || 'Not available')}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                              <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#060911] border border-[#E2E8F0] dark:border-[#1E293B] p-3">
                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#1D4ED8] dark:text-[#38BDF8] font-semibold mb-1">
                                  Research Objectives
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{objectivesText}</p>
                              </div>
                              <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#060911] border border-[#E2E8F0] dark:border-[#1E293B] p-3">
                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#0891B2] dark:text-cyan-400 font-semibold mb-1">
                                  Methodology
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{methodologyText}</p>
                              </div>
                              <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#060911] border border-[#E2E8F0] dark:border-[#1E293B] p-3">
                                <div className="font-mono text-[11px] uppercase tracking-wider text-[#0D9488] dark:text-teal-400 font-semibold mb-1">
                                  Important Findings
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{findingsText}</p>
                              </div>
                              <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#060911] border border-[#E2E8F0] dark:border-[#1E293B] p-3">
                                <div className="font-mono text-[11px] uppercase tracking-wider text-indigo-600 dark:text-indigo-400 font-semibold mb-1">
                                  Relevance to Research Question
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{relevanceText}</p>
                              </div>
                            </div>
                          </div>

                          {/* Right: Genuine Wikimedia Commons Scientific Reference Figure (only shown if legally retrieved & loaded) */}
                          {showFigure && p.figure && (
                            <figure className="lg:col-span-4 flex flex-col rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911] overflow-hidden self-start">
                              <a
                                href={p.figure.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="block bg-white dark:bg-[#0B111E] overflow-hidden"
                              >
                                <img
                                  src={p.figure.thumbUrl}
                                  alt={p.figure.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={() => setBrokenImageIds((prev) => ({ ...prev, [p.id]: true }))}
                                  className="w-full h-48 object-contain p-2 hover:scale-[1.02] transition-transform"
                                />
                              </a>
                              <figcaption className="p-3 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-1 text-[11px] leading-snug">
                                <div className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2">
                                  {p.figure.caption}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  Related scientific illustration · {p.figure.sourceName} ({p.figure.license})
                                </div>
                                <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                                  <span className="truncate">By {p.figure.attribution}</span>
                                  <a
                                    href={p.figure.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline shrink-0 font-semibold"
                                  >
                                    Attribution
                                  </a>
                                </div>
                              </figcaption>
                            </figure>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: 03. DATA AGENT */}
          {activeTab === 'data' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl shadow-sm overflow-hidden">
                {/* Header strip */}
                <div className="px-6 py-4 bg-gradient-to-r from-[#EFF6FF]/95 via-[#F5F3FF]/60 to-[#F0FDFA]/70 dark:from-[#0F1B33]/90 dark:via-[#12162E]/70 dark:to-[#0D131F] border-b border-[#E2E8F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-100 via-sky-100 to-purple-100 dark:from-[#1D4ED8]/30 dark:via-sky-500/20 dark:to-purple-500/20 border border-blue-200/80 dark:border-[#38BDF8]/30 flex items-center justify-center shrink-0 shadow-2xs">
                      <Database className="w-5 h-5 text-[#1D4ED8] dark:text-[#38BDF8]" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-[#0F2747] dark:text-white">03. Data Agent</h2>
                        {dataOut && (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                              dataOut.sourceType === 'none' || dataOut.hasDataset === false
                                ? 'bg-orange-50 border-orange-200/80 text-orange-700 dark:bg-orange-500/15 dark:border-orange-400/25 dark:text-orange-300'
                                : 'bg-teal-50 border-teal-200/80 text-teal-700 dark:bg-teal-500/15 dark:border-teal-400/25 dark:text-teal-300'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                dataOut.sourceType === 'none' || dataOut.hasDataset === false
                                  ? 'bg-orange-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                            {dataOut.sourceType === 'none' || dataOut.hasDataset === false
                              ? 'No Dataset Uploaded'
                              : dataOut.sourceType === 'synthetic_sample'
                                ? 'Generated Sample Dataset'
                                : 'Uploaded User Dataset (Read-Only Preserved)'}
                          </span>
                        )}
                      </div>
                      {dataOut && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {dataOut.fileName} · {dataOut.sourceType === 'none' || dataOut.hasDataset === false ? 'No Dataset Uploaded' : dataOut.sourceType === 'synthetic_sample' ? 'Generated Sample Dataset' : 'Uploaded User Dataset (Read-Only Preserved)'}
                        </p>
                      )}
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 px-4 py-2 border border-[#BFDBFE] dark:border-[#1E3A5F] bg-white dark:bg-[#060911] hover:bg-[#EFF6FF] dark:hover:bg-[#0F1B33] hover:border-[#1D4ED8] dark:hover:border-[#38BDF8] rounded-xl text-xs font-semibold cursor-pointer text-[#1D4ED8] dark:text-[#38BDF8] shadow-2xs hover:shadow-sm hover:-translate-y-0.5 transition-all shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    Replace CSV / TSV / Excel
                    <input type="file" accept=".csv,.tsv,.xlsx,.xls" className="hidden" onChange={handleUploadNewDataset} />
                  </label>
                </div>

                <div className="p-6 space-y-6">
                  {!dataOut ? (
                    <div className="rounded-2xl border border-dashed border-[#BFDBFE] dark:border-[#1E3A5F] bg-gradient-to-r from-[#F0F7FF]/75 via-[#F5F3FF]/50 to-[#F0FDFA]/60 dark:from-[#091224]/70 dark:to-[#0D131F] p-5 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                      <span className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-400/25 flex items-center justify-center shrink-0">
                        <Database className="w-4.5 h-4.5 text-[#1D4ED8] dark:text-[#38BDF8]" />
                      </span>
                      <p>Upload a CSV/Excel dataset or run the workflow to inspect, clean, and analyze records.</p>
                    </div>
                  ) : (
                    <>
                      {/* 4 Key Dataset Metrics — Multicolor Pastel Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        {[
                          {
                            l: 'Cleaned Rows',
                            v: dataOut.rowCount,
                            Icon: Database,
                            cardBg:
                              'bg-gradient-to-br from-sky-50/95 via-blue-50/65 to-white dark:from-sky-500/15 dark:via-[#0B162C]/80 dark:to-[#060911] border-sky-200/90 dark:border-sky-400/25 hover:border-sky-300 dark:hover:border-sky-400/45',
                            iconBox:
                              'bg-sky-100 border-sky-200 text-[#0284C7] dark:bg-sky-500/20 dark:border-sky-400/30 dark:text-sky-300',
                            accentBar: 'from-sky-400 to-[#1D4ED8]',
                          },
                          {
                            l: 'Duplicates Removed',
                            v: dataOut.duplicateCount,
                            Icon: Layers,
                            cardBg:
                              'bg-gradient-to-br from-purple-50/95 via-violet-50/65 to-white dark:from-purple-500/15 dark:via-[#15112E]/80 dark:to-[#060911] border-purple-200/90 dark:border-purple-400/25 hover:border-purple-300 dark:hover:border-purple-400/45',
                            iconBox:
                              'bg-purple-100 border-purple-200 text-purple-600 dark:bg-purple-500/20 dark:border-purple-400/30 dark:text-purple-300',
                            accentBar: 'from-purple-400 to-violet-500',
                          },
                          {
                            l: 'Missing Before',
                            v: dataOut.totalMissingBefore,
                            Icon: AlertCircle,
                            cardBg:
                              'bg-gradient-to-br from-orange-50/95 via-amber-50/65 to-white dark:from-orange-500/15 dark:via-[#22150B]/80 dark:to-[#060911] border-orange-200/90 dark:border-orange-400/25 hover:border-orange-300 dark:hover:border-orange-400/45',
                            iconBox:
                              'bg-orange-100 border-orange-200 text-orange-600 dark:bg-orange-500/20 dark:border-orange-400/30 dark:text-orange-300',
                            accentBar: 'from-orange-400 to-amber-500',
                          },
                          {
                            l: 'Missing After',
                            v: dataOut.totalMissingAfter,
                            Icon: CheckCircle2,
                            cardBg:
                              'bg-gradient-to-br from-emerald-50/95 via-teal-50/65 to-white dark:from-emerald-500/15 dark:via-[#081D1B]/80 dark:to-[#060911] border-emerald-200/90 dark:border-emerald-400/25 hover:border-emerald-300 dark:hover:border-emerald-400/45',
                            iconBox:
                              'bg-emerald-100 border-emerald-200 text-emerald-600 dark:bg-emerald-500/20 dark:border-emerald-400/30 dark:text-emerald-300',
                            accentBar: 'from-emerald-400 to-teal-500',
                          },
                        ].map((m) => {
                          const MetricIcon = m.Icon;
                          return (
                            <div
                              key={m.l}
                              className={`relative overflow-hidden border rounded-2xl p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${m.cardBg}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                  {m.l}
                                </span>
                                <span
                                  className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${m.iconBox}`}
                                >
                                  <MetricIcon className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <div className="font-mono text-2xl font-bold text-[#0F2747] dark:text-white mt-2 tabular-nums">
                                {m.v}
                              </div>
                              <div
                                aria-hidden="true"
                                className={`mt-3 h-1 w-12 rounded-full bg-gradient-to-r opacity-85 ${m.accentBar}`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {dataOut.aiInterpretation && (
                        <div className="rounded-2xl bg-gradient-to-r from-sky-50/90 via-indigo-50/60 to-purple-50/75 dark:from-[#0B172E]/85 dark:via-[#121633]/75 dark:to-[#191330]/75 border border-indigo-200/80 dark:border-indigo-400/25 px-4 py-4 flex items-start gap-3.5 shadow-2xs hover:shadow-xs transition-all">
                          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-100 to-purple-100 dark:from-blue-500/25 dark:to-purple-500/25 border border-purple-200/80 dark:border-purple-400/30 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                            <Info className="w-4 h-4 text-purple-600 dark:text-purple-300" />
                          </span>
                          <p className="text-sm text-[#0F2747] dark:text-slate-200 leading-relaxed">
                            {dataOut.aiInterpretation}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {/* Cleaning Summary — Teal & Green Pastel Card */}
                        <div className="rounded-2xl border border-teal-200/80 dark:border-teal-400/25 bg-gradient-to-br from-teal-50/80 via-emerald-50/40 to-white dark:from-teal-500/10 dark:via-[#0A181A]/75 dark:to-[#060911] p-4 shadow-2xs hover:shadow-sm transition-all">
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/30 flex items-center justify-center shrink-0">
                                <ListChecks className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                              </span>
                              <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-teal-900 dark:text-teal-200">
                                Cleaning Summary
                              </h3>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-400/25 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              {dataOut.cleaningSummary.length}
                            </span>
                          </div>
                          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {dataOut.cleaningSummary.map((c, i) => (
                              <li key={i} className="flex items-start gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                    i % 2 === 0 ? 'bg-teal-500' : 'bg-emerald-500'
                                  }`}
                                />
                                <span>{c}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Data Quality Notes — Pink & Rose Pastel Card */}
                        <div className="rounded-2xl border border-pink-200/80 dark:border-pink-400/25 bg-gradient-to-br from-pink-50/80 via-rose-50/40 to-white dark:from-pink-500/10 dark:via-[#1D101B]/75 dark:to-[#060911] p-4 shadow-2xs hover:shadow-sm transition-all">
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-pink-100 dark:bg-pink-500/20 border border-pink-200 dark:border-pink-400/30 flex items-center justify-center shrink-0">
                                <ShieldCheck className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" />
                              </span>
                              <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-pink-900 dark:text-pink-200">
                                Data Quality Notes
                              </h3>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-rose-100/90 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-400/25 text-[10px] font-mono font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                              {dataOut.dataQualityNotes.length}
                            </span>
                          </div>
                          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {dataOut.dataQualityNotes.map((n, i) => (
                              <li key={i} className="flex items-start gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                    i % 3 === 0 ? 'bg-pink-500' : i % 3 === 1 ? 'bg-purple-500' : 'bg-orange-400'
                                  }`}
                                />
                                <span>{n}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Descriptive statistics table */}
                      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] overflow-hidden shadow-2xs">
                        <div className="px-4 py-3 bg-gradient-to-r from-sky-50/85 via-purple-50/55 to-teal-50/60 dark:from-[#0A182E] dark:via-[#121633] dark:to-[#0B1E23] border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/30 flex items-center justify-center shrink-0">
                              <Table2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                            </span>
                            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0F2747] dark:text-slate-200">
                              Descriptive Statistics
                            </h3>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200/80 text-teal-700 dark:bg-teal-500/15 dark:border-teal-400/25 dark:text-teal-300 text-[11px] font-mono font-semibold tabular-nums">
                            {dataOut.columnStats.length} {dataOut.columnStats.length === 1 ? 'column' : 'columns'}
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
                            <thead>
                              <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911]/60 text-slate-500 dark:text-slate-400">
                                <th className="py-2.5 pl-4 pr-3 font-semibold">Column</th>
                                <th className="py-2.5 pr-3 font-semibold">Type</th>
                                <th className="py-2.5 pr-3 text-right font-semibold">Missing</th>
                                <th className="py-2.5 pr-3 text-right font-semibold">Mean</th>
                                <th className="py-2.5 pr-3 text-right font-semibold">Median</th>
                                <th className="py-2.5 pr-3 text-right font-semibold">SD</th>
                                <th className="py-2.5 pr-3 text-right font-semibold">Min</th>
                                <th className="py-2.5 pl-3 pr-4 text-right font-semibold">Max</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                              {dataOut.columnStats.length === 0 ? (
                                <tr>
                                  <td colSpan={8} className="py-6 px-4 text-center font-sans text-xs text-slate-500 dark:text-slate-400">
                                    No dataset columns available to summarize yet.
                                  </td>
                                </tr>
                              ) : (
                                dataOut.columnStats.map((col) => {
                                  const typeBadgeClass =
                                    col.type === 'numeric'
                                      ? 'bg-sky-100/90 border-sky-200 text-sky-700 dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300'
                                      : col.type === 'categorical'
                                        ? 'bg-pink-100/90 border-pink-200 text-pink-700 dark:bg-pink-500/15 dark:border-pink-400/25 dark:text-pink-300'
                                        : col.type === 'date'
                                          ? 'bg-orange-100/90 border-orange-200 text-orange-700 dark:bg-orange-500/15 dark:border-orange-400/25 dark:text-orange-300'
                                          : 'bg-emerald-100/90 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300';

                                  return (
                                    <tr key={col.name} className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors">
                                      <td className="py-2.5 pl-4 pr-3 font-medium text-[#0F2747] dark:text-white">{col.name}</td>
                                      <td className="py-2.5 pr-3">
                                        <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${typeBadgeClass}`}>
                                          {col.type}
                                        </span>
                                      </td>
                                      <td
                                        className={`py-2.5 pr-3 text-right font-semibold ${
                                          col.missingCount === 0
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-orange-600 dark:text-orange-400'
                                        }`}
                                      >
                                        {col.missingCount} ({col.missingPct}%)
                                      </td>
                                      <td className="py-2.5 pr-3 text-right">{col.mean ?? '—'}</td>
                                      <td className="py-2.5 pr-3 text-right">{col.median ?? '—'}</td>
                                      <td className="py-2.5 pr-3 text-right">{col.stdDev ?? '—'}</td>
                                      <td className="py-2.5 pr-3 text-right">{col.min ?? '—'}</td>
                                      <td className="py-2.5 pl-3 pr-4 text-right">{col.max ?? '—'}</td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Pearson Correlation Matrix Heatmap */}
                      {dataOut.correlationMatrix.columns.length >= 2 && (
                        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-gradient-to-br from-orange-50/35 via-[#F8FAFC] to-sky-50/45 dark:from-[#12162A]/60 dark:via-[#060911]/60 dark:to-[#091826]/60 p-4 overflow-x-auto shadow-2xs">
                          <div className="flex items-center gap-2 mb-3">
                            <span className="w-6 h-6 rounded-lg bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/30 flex items-center justify-center shrink-0">
                              <Layers className="w-3.5 h-3.5 text-orange-600 dark:text-orange-300" />
                            </span>
                            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0F2747] dark:text-slate-300">
                              Pearson Correlation Matrix
                            </h3>
                          </div>
                          <table className="text-xs font-mono tabular-nums border-separate border-spacing-1">
                            <thead>
                              <tr>
                                <th />
                                {dataOut.correlationMatrix.columns.map((c) => (
                                  <th key={c} className="px-2 py-1 text-left font-normal text-slate-500 dark:text-slate-400 max-w-[90px] truncate">{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {dataOut.correlationMatrix.columns.map((rowCol, i) => {
                                const rowObj = dataOut.correlationMatrix.rows?.find((r) => r.column === rowCol)
                                  || dataOut.correlationMatrix.rows?.[i];
                                const rowValues = rowObj?.values || dataOut.correlationMatrix.values?.[i] || [];
                                return (
                                  <tr key={rowCol}>
                                    <td className="pr-2 py-1 text-slate-500 dark:text-slate-400 whitespace-nowrap">{rowCol}</td>
                                    {rowValues.map((val, j) => (
                                      <td key={j} className={`px-2.5 py-1.5 text-center rounded ${corrColor(val)}`}>
                                        {Number(val).toFixed(2)}
                                      </td>
                                    ))}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: 04. HYPOTHESIS AGENT */}
          {activeTab === 'hypothesis' && (
            <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 bg-gradient-to-r from-[#EFF6FF]/95 via-purple-50/70 to-teal-50/70 dark:from-[#0F1B33]/90 dark:via-[#151231]/75 dark:to-[#0A1E21]/80 border-b border-[#E2E8F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-100 via-sky-100 to-teal-100 dark:from-purple-500/25 dark:via-sky-500/20 dark:to-teal-500/20 border border-purple-200/80 dark:border-purple-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                    <Lightbulb className="w-5 h-5 text-purple-600 dark:text-purple-300" />
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <h2 className="font-display text-lg font-bold text-[#0F2747] dark:text-white">04. Hypothesis Agent</h2>
                    {hypOut && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-100/90 border border-sky-200 text-[#1D4ED8] dark:bg-sky-500/15 dark:border-sky-400/30 dark:text-sky-300 text-[11px] font-semibold tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1D4ED8] dark:bg-sky-400" />
                        {hypOut.hypotheses.length} {hypOut.hypotheses.length === 1 ? 'Hypothesis' : 'Hypotheses'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-5">
                {!hypOut ? (
                  <div className="rounded-2xl border border-dashed border-[#BFDBFE] dark:border-[#1E3A5F] bg-gradient-to-r from-[#F0F7FF]/75 via-purple-50/50 to-teal-50/50 dark:from-[#091224]/70 dark:to-[#0D131F] p-5 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                    <span className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/30 flex items-center justify-center shrink-0">
                      <Lightbulb className="w-4.5 h-4.5 text-purple-600 dark:text-purple-300" />
                    </span>
                    <p>Run the workflow to generate testable H0 / H1 hypotheses grounded in literature and dataset columns.</p>
                  </div>
                ) : (
                  <>
                    <div className="rounded-2xl bg-gradient-to-r from-sky-50/90 via-indigo-50/55 to-purple-50/70 dark:from-[#0B172E]/85 dark:via-[#121633]/75 dark:to-[#191330]/75 border border-sky-200/80 dark:border-sky-400/25 px-4 py-3.5 flex items-start gap-3 shadow-2xs">
                      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-100 to-indigo-100 dark:from-sky-500/20 dark:to-indigo-500/20 border border-sky-200/80 dark:border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
                        <GitBranch className="w-4 h-4 text-[#1D4ED8] dark:text-[#38BDF8]" />
                      </span>
                      <p className="text-xs sm:text-sm text-[#0F2747] dark:text-slate-200 leading-relaxed">{hypOut.variableMappingNotes}</p>
                    </div>

                    <div className="space-y-4">
                      {hypOut.hypotheses.map((h, idx) => {
                        const cardThemes = [
                          {
                            wrapper:
                              'border-sky-200/85 dark:border-sky-400/25 bg-gradient-to-br from-sky-50/65 via-white to-purple-50/45 dark:from-[#0A162B]/80 dark:via-[#080D19] dark:to-[#120F24]/75 hover:border-sky-300 dark:hover:border-sky-400/45',
                            badge:
                              'bg-gradient-to-r from-sky-100 to-blue-100 border-sky-200 text-[#1D4ED8] dark:from-sky-500/20 dark:to-blue-500/20 dark:border-sky-400/30 dark:text-[#38BDF8]',
                            pairChip:
                              'bg-purple-50/90 border-purple-200/85 text-purple-700 dark:bg-purple-500/15 dark:border-purple-400/25 dark:text-purple-300',
                            dot: 'bg-purple-500',
                          },
                          {
                            wrapper:
                              'border-teal-200/85 dark:border-teal-400/25 bg-gradient-to-br from-teal-50/65 via-white to-emerald-50/45 dark:from-[#081C1D]/80 dark:via-[#080D19] dark:to-[#081C14]/75 hover:border-teal-300 dark:hover:border-teal-400/45',
                            badge:
                              'bg-gradient-to-r from-teal-100 to-emerald-100 border-teal-200 text-teal-700 dark:from-teal-500/20 dark:to-emerald-500/20 dark:border-teal-400/30 dark:text-teal-300',
                            pairChip:
                              'bg-sky-50/90 border-sky-200/85 text-[#0284C7] dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300',
                            dot: 'bg-teal-500',
                          },
                          {
                            wrapper:
                              'border-pink-200/85 dark:border-pink-400/25 bg-gradient-to-br from-pink-50/60 via-white to-orange-50/45 dark:from-[#1D101B]/80 dark:via-[#080D19] dark:to-[#1F140B]/75 hover:border-pink-300 dark:hover:border-pink-400/45',
                            badge:
                              'bg-gradient-to-r from-pink-100 to-rose-100 border-pink-200 text-pink-700 dark:from-pink-500/20 dark:to-rose-500/20 dark:border-pink-400/30 dark:text-pink-300',
                            pairChip:
                              'bg-orange-50/90 border-orange-200/85 text-orange-700 dark:bg-orange-500/15 dark:border-orange-400/25 dark:text-orange-300',
                            dot: 'bg-pink-500',
                          },
                          {
                            wrapper:
                              'border-purple-200/85 dark:border-purple-400/25 bg-gradient-to-br from-purple-50/65 via-white to-sky-50/45 dark:from-[#15112E]/80 dark:via-[#080D19] dark:to-[#0A182D]/75 hover:border-purple-300 dark:hover:border-purple-400/45',
                            badge:
                              'bg-gradient-to-r from-purple-100 to-violet-100 border-purple-200 text-purple-700 dark:from-purple-500/20 dark:to-violet-500/20 dark:border-purple-400/30 dark:text-purple-300',
                            pairChip:
                              'bg-emerald-50/90 border-emerald-200/85 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300',
                            dot: 'bg-orange-500',
                          },
                        ];
                        const theme = cardThemes[idx % cardThemes.length];

                        return (
                          <div
                            key={h.id}
                            className={`border rounded-2xl p-5 space-y-3.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${theme.wrapper}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold shadow-2xs ${theme.badge}`}>
                                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                                {h.id} · {h.recommendedTest}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-medium shadow-2xs ${theme.pairChip}`}>
                                {h.independentVariable} → {h.dependentVariable}
                              </span>
                            </div>

                            <h3 className="font-display text-base font-bold text-[#0F2747] dark:text-white">{h.title}</h3>
                            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{h.statement}</p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1 text-xs font-mono">
                              <div className="p-3.5 rounded-xl bg-gradient-to-br from-orange-50/85 via-amber-50/45 to-white dark:from-orange-500/10 dark:via-[#1E140B]/70 dark:to-[#0D131F] border border-orange-200/85 dark:border-orange-400/25 hover:border-orange-300 dark:hover:border-orange-400/45 shadow-2xs transition-colors">
                                <div className="flex items-center gap-2 mb-1.5">
                                  <span className="w-5 h-5 rounded-md bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/30 flex items-center justify-center shrink-0">
                                    <Scale className="w-3 h-3 text-orange-600 dark:text-orange-300" />
                                  </span>
                                  <span className="text-orange-700 dark:text-orange-300 font-semibold">Null Hypothesis (H0)</span>
                                </div>
                                <span className="text-slate-800 dark:text-slate-200 leading-relaxed block">{h.nullHypothesis}</span>
                              </div>

                              <div className="p-3.5 rounded-xl bg-gradient-to-br from-teal-50/85 via-emerald-50/45 to-white dark:from-teal-500/10 dark:via-[#081D1A]/70 dark:to-[#0D131F] border border-teal-200/85 dark:border-teal-400/25 hover:border-teal-300 dark:hover:border-teal-400/45 shadow-2xs transition-colors">
                                <div className="flex items-center gap-2 mb-1.5">
                                  <span className="w-5 h-5 rounded-md bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/30 flex items-center justify-center shrink-0">
                                    <Sparkles className="w-3 h-3 text-teal-600 dark:text-teal-300" />
                                  </span>
                                  <span className="text-teal-700 dark:text-teal-300 font-semibold">Alternative Hypothesis (H1)</span>
                                </div>
                                <span className="text-slate-800 dark:text-slate-200 leading-relaxed block">{h.alternativeHypothesis}</span>
                              </div>
                            </div>

                            <div className="flex items-start gap-2.5 pt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${theme.dot}`} />
                              <p>{h.reasoning}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB: 05. EXPERIMENT AGENT */}
          {activeTab === 'experiment' && (
            <div className="space-y-6">
              {/* Interactive statistical runner */}
              {dataOut && datasetStore && dataOut.hasDataset !== false && dataOut.sourceType !== 'none' && (
                <div className="bg-gradient-to-r from-white via-sky-50/60 to-purple-50/50 dark:from-[#0D131F] dark:via-[#0D172C] dark:to-[#141229] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl p-5 flex flex-wrap items-end gap-4 shadow-sm hover:shadow-md transition-all duration-200">
                  <div className="min-w-[180px] flex-1 sm:flex-initial">
                    <label className="flex items-center gap-2 text-[11px] font-mono font-semibold text-purple-700 dark:text-purple-300 mb-1.5">
                      <span className="w-5 h-5 rounded-md bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/30 flex items-center justify-center shrink-0">
                        <FlaskConical className="w-3 h-3 text-purple-600 dark:text-purple-300" />
                      </span>
                      Run Statistical Test
                    </label>
                    <select
                      value={customTest}
                      onChange={(e) => setCustomTest(e.target.value as StatisticalTestType)}
                      className="w-full px-3 py-2 text-xs bg-white/95 dark:bg-[#060911] border border-purple-200/90 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-purple-200/60 transition-all"
                    >
                      {STATISTICAL_TESTS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="min-w-[150px] flex-1 sm:flex-initial">
                    <label className="flex items-center gap-2 text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-300 mb-1.5">
                      <span className="w-5 h-5 rounded-md bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/30 flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="w-3 h-3 text-teal-600 dark:text-teal-300" />
                      </span>
                      Independent / Group (X)
                    </label>
                    <select
                      value={customX}
                      onChange={(e) => setCustomX(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white/95 dark:bg-[#060911] border border-teal-200/90 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-teal-200/60 transition-all"
                    >
                      <option value="">Auto-select</option>
                      {[...dataOut.categoricalColumns, ...dataOut.numericColumns].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="min-w-[150px] flex-1 sm:flex-initial">
                    <label className="flex items-center gap-2 text-[11px] font-mono font-semibold text-orange-700 dark:text-orange-300 mb-1.5">
                      <span className="w-5 h-5 rounded-md bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/30 flex items-center justify-center shrink-0">
                        <Target className="w-3 h-3 text-orange-600 dark:text-orange-300" />
                      </span>
                      Dependent / Outcome (Y)
                    </label>
                    <select
                      value={customY}
                      onChange={(e) => setCustomY(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white/95 dark:bg-[#060911] border border-orange-200/90 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-orange-200/60 transition-all"
                    >
                      <option value="">Auto-select</option>
                      {[...dataOut.numericColumns, ...dataOut.categoricalColumns].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={handleRunCustomTest}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] text-white text-xs font-semibold rounded-xl shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Compute Test
                  </button>
                </div>
              )}

              {!expOut ? (
                <div className="bg-white dark:bg-[#0D131F] border border-dashed border-[#BFDBFE] dark:border-[#1E3A5F] rounded-2xl p-6 flex items-center gap-3.5 text-sm text-slate-600 dark:text-slate-300 shadow-xs">
                  <span className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-400/30 flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4.5 h-4.5 text-[#1D4ED8] dark:text-[#38BDF8]" />
                  </span>
                  <p>Run the workflow to calculate exact test statistics, p-values, confidence intervals, and visualizations.</p>
                </div>
              ) : (
                expOut.experiments.map((exp, expIdx) => {
                  const badgeVariants = [
                    'bg-gradient-to-r from-sky-100 to-blue-100 border-sky-200 text-[#0369A1] dark:from-sky-500/20 dark:to-blue-500/20 dark:border-sky-400/30 dark:text-[#38BDF8]',
                    'bg-gradient-to-r from-purple-100 to-violet-100 border-purple-200 text-purple-700 dark:from-purple-500/20 dark:to-violet-500/20 dark:border-purple-400/30 dark:text-purple-300',
                    'bg-gradient-to-r from-teal-100 to-emerald-100 border-teal-200 text-teal-700 dark:from-teal-500/20 dark:to-emerald-500/20 dark:border-teal-400/30 dark:text-teal-300',
                    'bg-gradient-to-r from-pink-100 to-rose-100 border-pink-200 text-pink-700 dark:from-pink-500/20 dark:to-rose-500/20 dark:border-pink-400/30 dark:text-pink-300',
                  ];

                  const statCards = [
                    {
                      label: exp.statisticName,
                      value: exp.testStatistic,
                      Icon: Calculator,
                      cardBg:
                        'bg-gradient-to-br from-sky-50/95 via-blue-50/60 to-white dark:from-sky-500/15 dark:via-[#0B162C]/80 dark:to-[#060911] border-sky-200/90 dark:border-sky-400/25 hover:border-sky-300 dark:hover:border-sky-400/45',
                      iconBox:
                        'bg-sky-100 border-sky-200 text-[#0284C7] dark:bg-sky-500/20 dark:border-sky-400/30 dark:text-sky-300',
                      accentBar: 'from-sky-400 to-[#1D4ED8]',
                    },
                    {
                      label: 'p-value (α=0.05)',
                      value: exp.pValue,
                      Icon: Activity,
                      cardBg:
                        'bg-gradient-to-br from-purple-50/95 via-violet-50/60 to-white dark:from-purple-500/15 dark:via-[#15112E]/80 dark:to-[#060911] border-purple-200/90 dark:border-purple-400/25 hover:border-purple-300 dark:hover:border-purple-400/45',
                      iconBox:
                        'bg-purple-100 border-purple-200 text-purple-600 dark:bg-purple-500/20 dark:border-purple-400/30 dark:text-purple-300',
                      accentBar: 'from-purple-400 to-violet-500',
                    },
                    {
                      label: 'Sample Size (n)',
                      value: exp.sampleSize,
                      Icon: Users,
                      cardBg:
                        'bg-gradient-to-br from-emerald-50/95 via-teal-50/60 to-white dark:from-emerald-500/15 dark:via-[#081D1B]/80 dark:to-[#060911] border-emerald-200/90 dark:border-emerald-400/25 hover:border-emerald-300 dark:hover:border-emerald-400/45',
                      iconBox:
                        'bg-emerald-100 border-emerald-200 text-emerald-600 dark:bg-emerald-500/20 dark:border-emerald-400/30 dark:text-emerald-300',
                      accentBar: 'from-emerald-400 to-teal-500',
                    },
                    {
                      label: exp.effectSize?.name || '95% CI',
                      value: exp.effectSize
                        ? exp.effectSize.value
                        : exp.confidenceInterval
                          ? `[${exp.confidenceInterval.low}, ${exp.confidenceInterval.high}]`
                          : '—',
                      Icon: TrendingUp,
                      cardBg:
                        'bg-gradient-to-br from-pink-50/95 via-orange-50/55 to-white dark:from-pink-500/15 dark:via-[#1F1219]/80 dark:to-[#060911] border-pink-200/90 dark:border-pink-400/25 hover:border-pink-300 dark:hover:border-pink-400/45',
                      iconBox:
                        'bg-pink-100 border-pink-200 text-pink-600 dark:bg-pink-500/20 dark:border-pink-400/30 dark:text-pink-300',
                      accentBar: 'from-pink-400 to-orange-400',
                    },
                  ];

                  return (
                    <div
                      key={exp.id}
                      className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200"
                    >
                      <div className="px-6 py-4 bg-gradient-to-r from-[#EFF6FF]/95 via-purple-50/55 to-teal-50/60 dark:from-[#0F1B33]/90 dark:via-[#14122B]/75 dark:to-[#0A1D22]/80 border-b border-[#E2E8F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-100 via-blue-100 to-purple-100 dark:from-sky-500/25 dark:via-blue-500/20 dark:to-purple-500/20 border border-sky-200/80 dark:border-sky-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                            <BarChart3 className="w-4.5 h-4.5 text-[#1D4ED8] dark:text-[#38BDF8]" />
                          </span>
                          <div className="min-w-0">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-mono font-semibold shadow-2xs ${
                                badgeVariants[expIdx % badgeVariants.length]
                              }`}
                            >
                              {exp.hypothesisId} · {exp.testType}
                            </span>
                            <h3 className="font-display text-base font-bold text-[#0F2747] dark:text-white mt-1">
                              {exp.variablesUsed.x} {exp.variablesUsed.y ? `vs. ${exp.variablesUsed.y}` : ''}
                            </h3>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-mono font-semibold shadow-2xs shrink-0 ${
                            exp.isSignificant
                              ? 'bg-emerald-50 border-emerald-200/90 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-300'
                              : 'bg-orange-50 border-orange-200/90 text-orange-700 dark:bg-orange-500/15 dark:border-orange-400/30 dark:text-orange-300'
                          }`}
                        >
                          {exp.isSignificant ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {exp.decision}
                        </span>
                      </div>

                      <div className="p-6 space-y-5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs font-mono tabular-nums">
                          {statCards.map((card) => {
                            const CardIcon = card.Icon;
                            return (
                              <div
                                key={card.label}
                                className={`p-4 rounded-2xl border shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${card.cardBg}`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-slate-600 dark:text-slate-300 font-semibold truncate">{card.label}</span>
                                  <span className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${card.iconBox}`}>
                                    <CardIcon className="w-3.5 h-3.5" />
                                  </span>
                                </div>
                                <span className="text-lg sm:text-xl font-bold text-[#0F2747] dark:text-white mt-2 block">
                                  {card.value}
                                </span>
                                <div aria-hidden="true" className={`mt-2.5 h-1 w-10 rounded-full bg-gradient-to-r opacity-85 ${card.accentBar}`} />
                              </div>
                            );
                          })}
                        </div>

                        {exp.chartData.length > 0 && (
                          <div className="rounded-2xl border border-sky-100 dark:border-[#1E293B] bg-gradient-to-b from-[#F8FAFC]/85 to-white dark:from-[#08101E]/70 dark:to-[#060911]/70 p-4">
                            <div className="h-52">
                              <ResponsiveContainer width="100%" height="100%">
                                {exp.chartType === 'bar' ? (
                                  <BarChart data={exp.chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <Tooltip
                                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                                      wrapperStyle={{ outline: 'none', zIndex: 30 }}
                                      contentStyle={{
                                        backgroundColor: '#FFFFFF',
                                        border: '1px solid #E2E8F0',
                                        borderRadius: '10px',
                                        boxShadow: '0 10px 25px -5px rgba(15, 39, 71, 0.14)',
                                        color: '#0F172A',
                                        fontSize: '12.5px',
                                        fontWeight: 600,
                                        padding: '10px 14px',
                                      }}
                                      itemStyle={{ color: '#0F172A', fontWeight: 600 }}
                                      labelStyle={{ color: '#0F172A', fontWeight: 700, marginBottom: '4px' }}
                                    />
                                    <Bar dataKey="value" maxBarSize={54} radius={[6, 6, 0, 0]}>
                                      {exp.chartData.map((_, barIdx) => (
                                        <Cell key={`exp-bar-${barIdx}`} fill={getExpBarColor(barIdx)} />
                                      ))}
                                    </Bar>
                                  </BarChart>
                                ) : (
                                  <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                                    <XAxis type="number" dataKey="label" name={exp.variablesUsed.x} tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <YAxis type="number" dataKey="value" name={exp.variablesUsed.y || 'Y'} tick={{ fontSize: 11, fill: '#64748B' }} />
                                    <Tooltip
                                      cursor={{ strokeDasharray: '3 3', stroke: '#0891B2' }}
                                      wrapperStyle={{ outline: 'none', zIndex: 30 }}
                                      contentStyle={{
                                        backgroundColor: '#FFFFFF',
                                        border: '1px solid #E2E8F0',
                                        borderRadius: '10px',
                                        boxShadow: '0 10px 25px -5px rgba(15, 39, 71, 0.14)',
                                        color: '#0F172A',
                                        fontSize: '12.5px',
                                        fontWeight: 600,
                                        padding: '10px 14px',
                                      }}
                                      itemStyle={{ color: '#0F172A', fontWeight: 600 }}
                                      labelStyle={{ color: '#0F172A', fontWeight: 700, marginBottom: '4px' }}
                                    />
                                    <Scatter data={exp.chartData.map((d) => ({ ...d, label: Number(d.label) }))} fill="#1D4ED8" />
                                  </ScatterChart>
                                )}
                              </ResponsiveContainer>
                            </div>
                          </div>
                        )}

                        <div className="rounded-xl bg-gradient-to-r from-sky-50/75 via-purple-50/45 to-teal-50/55 dark:from-[#0B172E]/70 dark:via-[#14112B]/60 dark:to-[#0A1C1F]/60 border border-sky-200/75 dark:border-sky-400/20 px-4 py-3.5 flex items-start gap-3">
                          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-100 to-purple-100 dark:from-blue-500/20 dark:to-purple-500/20 border border-purple-200/80 dark:border-purple-400/30 flex items-center justify-center shrink-0 mt-0.5">
                            <Info className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                          </span>
                          <p className="text-sm text-[#0F2747] dark:text-slate-200 leading-relaxed">{exp.interpretation}</p>
                        </div>

                        {exp.nonIndependentWith && exp.nonIndependentWith.length > 0 && (
                          <div className="rounded-xl bg-orange-50/80 dark:bg-orange-500/10 border border-orange-200/80 dark:border-orange-400/25 px-3.5 py-2.5 flex items-start gap-2 text-xs text-orange-700 dark:text-orange-300">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <p>
                              Note: Shares the exact same variable pair as {exp.nonIndependentWith.join(', ')}; treat as complementary analysis rather than independent confirmation.
                            </p>
                          </div>
                        )}

                        {typeof exp.adjustedPValueHolm === 'number' && (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-50/80 dark:bg-purple-500/10 border border-purple-200/80 dark:border-purple-400/25 text-xs font-mono text-purple-700 dark:text-purple-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                            Holm-adjusted p = {exp.adjustedPValueHolm} ({exp.adjustedDecisionHolm || exp.decision})
                          </div>
                        )}

                        {exp.assumptionChecks.length > 0 && (
                          <div className="rounded-xl border border-teal-200/75 dark:border-teal-400/20 bg-gradient-to-br from-teal-50/45 via-emerald-50/25 to-white dark:from-teal-500/5 dark:via-[#081515]/50 dark:to-[#0D131F] px-4 py-3">
                            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                              {exp.assumptionChecks.map((a, i) => (
                                <li key={i} className="flex items-start gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                      i % 3 === 0 ? 'bg-teal-500' : i % 3 === 1 ? 'bg-sky-500' : 'bg-pink-500'
                                    }`}
                                  />
                                  <span>{a}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB: 06. CRITIC AGENT */}
          {activeTab === 'critic' && (
            <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#0F2747] dark:text-white">06. Critic Agent</h2>
                {criticOut && (
                  <span className={`text-xs font-mono font-semibold ${criticOut.reviewStatus === 'Needs Revision' ? 'text-amber-600 dark:text-amber-400' : 'text-[#0D9488] dark:text-teal-400'}`}>
                    {criticOut.reviewStatus}
                  </span>
                )}
              </div>
              {!criticOut ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">Run the workflow for independent quality evaluation and assumption auditing.</p>
              ) : (
                <>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{criticOut.qualitySummary}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911]">
                      <div className="font-mono uppercase text-[#0891B2] dark:text-[#38BDF8] mb-1.5 font-semibold">Data Quality</div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{criticOut.dataQualityEvaluation}</p>
                    </div>
                    <div className="p-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911]">
                      <div className="font-mono uppercase text-[#0891B2] dark:text-[#38BDF8] mb-1.5 font-semibold">Methodology</div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{criticOut.methodologyEvaluation}</p>
                    </div>
                    <div className="p-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911]">
                      <div className="font-mono uppercase text-[#0891B2] dark:text-[#38BDF8] mb-1.5 font-semibold">Statistical Validation</div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{criticOut.statisticalValidation}</p>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Identified Issues</h3>
                    <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] border border-[#E2E8F0] dark:border-[#1E293B] rounded-lg bg-[#F8FAFC] dark:bg-[#060911]">
                      {criticOut.identifiedIssues.map((iss, idx) => (
                        <div key={idx} className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 mr-2">[{iss.severity}] {iss.area}:</span>
                            <span className="text-slate-700 dark:text-slate-200">{iss.issue}</span>
                          </div>
                          <button
                            onClick={() => setActiveTab(iss.targetAgent)}
                            className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline font-semibold whitespace-nowrap shrink-0"
                          >
                            Inspect {iss.targetAgent} →
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                    <div>
                      <h3 className="font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Limitations</h3>
                      <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-300">
                        {criticOut.limitations.map((l, i) => <li key={i}>{l}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Improvement Suggestions</h3>
                      <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-300">
                        {criticOut.improvementSuggestions.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: 07. REPORT AGENT */}
          {activeTab === 'report' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-4 shadow-xs no-print">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2747] dark:text-white">
                  <FileText className="w-4 h-4 text-[#1D4ED8] dark:text-[#38BDF8]" />
                  Final Scientific Research Report
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={runningAgent === 'report'}
                    onClick={handleRegenerateReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    {runningAgent === 'report' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Regenerate
                  </button>
                  {reportOut && (
                    <>
                      <button
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                      <button
                        onClick={() => exportReportToPDF(project, reportOut)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-lg text-xs font-semibold shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PDF
                      </button>
                      <button
                        disabled={exportingDocx}
                        onClick={handleDownloadDOCX}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-lg text-xs font-semibold shadow-xs"
                      >
                        {exportingDocx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Download DOCX
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!reportOut ? (
                <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-8 text-sm text-slate-500 dark:text-slate-400 shadow-xs">
                  Run the full workflow or click Regenerate to compile the 15-section scientific manuscript.
                </div>
              ) : (
                <article className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-8 sm:p-10 space-y-6 max-w-4xl shadow-xs">
                  <header className="border-b border-[#E2E8F0] dark:border-[#1E293B] pb-5">
                    <h2 className="font-display text-2xl font-bold text-[#0F2747] dark:text-white leading-snug">
                      {reportOut.title}
                    </h2>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-2">
                      {project.domain} · {project.researchType} · {project.researchApproach} · Generated {new Date(reportOut.generatedAtIso).toLocaleString()}
                    </p>
                  </header>

                  {[
                    ['1. Abstract', reportOut.abstract],
                    ['2. Introduction', reportOut.introduction],
                    ['3. Problem Statement', reportOut.problemStatement],
                    ['4. Research Objectives', reportOut.researchObjectives],
                    ['5. Literature Review', reportOut.literatureReview],
                    ['6. Research Gap', reportOut.researchGap],
                    ['7. Research Methodology', reportOut.researchMethodology],
                    ['8. Dataset Description', reportOut.datasetDescription],
                    ['9. Hypotheses', reportOut.hypothesisSection],
                    ['10. Experimental Results', reportOut.experimentalResults],
                    ['11. Discussion', reportOut.discussion],
                    ['12. Critic Evaluation', reportOut.criticEvaluation],
                    ['13. Conclusion', reportOut.conclusion],
                    ['14. Limitations', reportOut.limitations],
                  ].map(([heading, content]) => (
                    <section key={heading} className="space-y-1.5">
                      <h3 className="font-display text-base font-bold text-[#0F2747] dark:text-white">{heading}</h3>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                        {content || 'Section not available for this run.'}
                      </p>
                    </section>
                  ))}

                  <section className="space-y-2 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                    <h3 className="font-display text-base font-bold text-[#0F2747] dark:text-white">15. References</h3>
                    {reportOut.references.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">No external scholarly references retrieved during this run.</p>
                    ) : (
                      <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                        {reportOut.references.map((ref) => (
                          <li key={ref.index}>
                            [{ref.index}] {ref.citation}{' '}
                            {ref.url && (
                              <a href={ref.url} target="_blank" rel="noreferrer" className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline">
                                {ref.url}
                              </a>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </article>
              )}
            </div>
          )}

          {/* TAB: EXECUTION LOGS */}
          {activeTab === 'logs' && (
            <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-2 shadow-xs">
              <h2 className="font-display text-base font-semibold text-[#0F2747] dark:text-white mb-3">Workflow Execution Logs</h2>
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">Execution events will be recorded here as agents execute.</p>
              ) : (
                <div className="font-mono text-xs divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {logs.map((entry, idx) => (
                    <div key={idx} className="py-2 flex flex-wrap gap-x-3 gap-y-1">
                      <span className="text-slate-400 tabular-nums">{entry.timestamp}</span>
                      <span className="font-semibold text-[#0891B2] dark:text-[#38BDF8]">{entry.agent}</span>
                      <span className={entry.level === 'error' ? 'text-red-500' : entry.level === 'warning' ? 'text-amber-500' : 'text-slate-700 dark:text-slate-200'}>
                        {entry.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
