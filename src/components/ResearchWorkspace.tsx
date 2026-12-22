import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  Upload,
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
  generateSampleDataset,
  runStatisticalTest,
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

  const autoStartedRef = useRef(false);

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
      pushLog('Data Agent', 'info', datasetStore ? `Inspecting uploaded dataset "${datasetStore.fileName}" non-destructively...` : 'No external dataset uploaded; generating reproducible sample dataset...');

      const rawDs = datasetStore || generateSampleDataset(project.domain, project.title);
      const { output: computedDataOut, cleanedDataset } = analyzeDataset(rawDs);
      setDatasetStore(cleanedDataset);

      const searchQuery = `${project.title} ${project.domain}`.slice(0, 120);
      const [litApiRes, dataAiRes] = await Promise.all([
        (async () => {
          const r = await fetch('/api/literature/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: searchQuery, limit: 8 }),
          });
          if (!r.ok) throw new Error(`Literature search failed (HTTP ${r.status})`);
          return (await r.json()) as {
            queryUsed: string;
            papers: PaperRecord[];
            sourcesQueried: string[];
            sourceErrors: string[];
          };
        })(),
        callAgentApi('data', project.llmProvider, {
          project: projectPayload,
          dataSummary: {
            fileName: computedDataOut.fileName,
            sourceType: computedDataOut.sourceType,
            rowCount: computedDataOut.rowCount,
            duplicateCount: computedDataOut.duplicateCount,
            totalMissingBefore: computedDataOut.totalMissingBefore,
            columnStats: computedDataOut.columnStats.slice(0, 10),
            correlationMatrix: computedDataOut.correlationMatrix,
          },
        }),
      ]);

      // Synthesize real retrieved papers with Literature Agent AI
      const litSynth = await callAgentApi('literature', project.llmProvider, {
        project: projectPayload,
        papers: litApiRes.papers,
      });
      const synthPayload = litSynth.output as Record<string, unknown>;
      const summariesMap = new Map<string, string>();
      if (Array.isArray(synthPayload.paperSummaries)) {
        synthPayload.paperSummaries.forEach((s) => {
          const obj = s as { id?: string; summary?: string };
          if (obj.id && obj.summary) summariesMap.set(obj.id, obj.summary);
        });
      }
      const enrichedPapers = litApiRes.papers.map((p) => ({
        ...p,
        aiSummary: summariesMap.get(p.id) || p.abstract.slice(0, 180),
      }));

      const finalLitOut: LiteratureOutput = {
        queryUsed: litApiRes.queryUsed,
        papers: enrichedPapers,
        sourcesQueried: litApiRes.sourcesQueried,
        sourceErrors: litApiRes.sourceErrors,
        literatureReview: String(synthPayload.literatureReview || ''),
        commonFindings: Array.isArray(synthPayload.commonFindings) ? (synthPayload.commonFindings as string[]) : [],
        methodologyComparison: String(synthPayload.methodologyComparison || ''),
        researchGaps: Array.isArray(synthPayload.researchGaps) ? (synthPayload.researchGaps as string[]) : [],
        limitationsOfExistingWork: Array.isArray(synthPayload.limitationsOfExistingWork) ? (synthPayload.limitationsOfExistingWork as string[]) : [],
        providerUsed: litSynth.providerUsed,
        fallbackNotice: litSynth.fallbackNotice,
      };
      setLitOut(finalLitOut);
      setAgentStatus('literature', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'literature', 'completed', `Retrieved ${enrichedPapers.length} real scholarly papers`, finalLitOut as unknown as Record<string, unknown>);
      pushLog('Literature Agent', 'success', `Retrieved ${enrichedPapers.length} real papers across ${litApiRes.sourcesQueried.join(', ')}.`);

      const finalDataOut: DataOutput = {
        ...computedDataOut,
        aiInterpretation: String((dataAiRes.output as { aiInterpretation?: string }).aiInterpretation || ''),
        providerUsed: dataAiRes.providerUsed,
      };
      setDataOut(finalDataOut);
      setAgentStatus('data', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'dataset', 'completed', cleanedDataset.fileName, cleanedDataset as unknown as Record<string, unknown>);
      await saveProjectArtifact(project.projectId, ownerId, 'data', 'completed', finalDataOut.overview, finalDataOut as unknown as Record<string, unknown>);
      pushLog('Data Agent', 'success', `${finalDataOut.overview} (${cleanedDataset.sourceType === 'synthetic_sample' ? 'sample dataset generated' : 'uploaded dataset preserved read-only'}).`);

      await logActivity(ownerId, project.projectId, project.title, 'Literature & Data Agents', `Fetched ${enrichedPapers.length} papers, analyzed ${finalDataOut.rowCount} rows`, 'success');
      setProgress(52);
      await updateProjectStatus(project.projectId, {
        currentStep: 'hypothesis',
        progress: 52,
        paperCount: enrichedPapers.length,
        hasDataset: true,
        datasetName: cleanedDataset.fileName,
        datasetRowCount: cleanedDataset.rowCount,
        datasetColCount: cleanedDataset.colCount,
      });
      onProjectUpdated({
        paperCount: enrichedPapers.length,
        hasDataset: true,
        datasetName: cleanedDataset.fileName,
        datasetRowCount: cleanedDataset.rowCount,
        datasetColCount: cleanedDataset.colCount,
        progress: 52,
      });

      // 3. HYPOTHESIS AGENT
      setAgentStatus('hypothesis', 'running');
      pushLog('Hypothesis Agent', 'info', 'Formulating testable H0/H1 hypotheses linked to actual dataset columns...');
      const hypRes = await callAgentApi('hypothesis', project.llmProvider, {
        project: projectPayload,
        papers: enrichedPapers,
        dataSummary: {
          numericColumns: finalDataOut.numericColumns,
          categoricalColumns: finalDataOut.categoricalColumns,
          columnStats: finalDataOut.columnStats.slice(0, 10),
        },
      });
      const finalHypOut: HypothesisOutput = {
        ...(hypRes.output as unknown as HypothesisOutput),
        providerUsed: hypRes.providerUsed,
        fallbackNotice: hypRes.fallbackNotice,
      };
      setHypOut(finalHypOut);
      setAgentStatus('hypothesis', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'hypothesis', 'completed', `Formulated ${finalHypOut.hypotheses?.length || 0} hypotheses`, finalHypOut as unknown as Record<string, unknown>);
      pushLog('Hypothesis Agent', 'success', `Generated ${finalHypOut.hypotheses?.length || 0} falsifiable hypotheses.`);
      setProgress(66);
      await updateProjectStatus(project.projectId, { currentStep: 'experiment', progress: 66 });

      // 4. EXPERIMENT AGENT (100% exact statistical calculations on cleaned rows!)
      setAgentStatus('experiment', 'running');
      pushLog('Experiment Agent', 'info', 'Executing exact statistical calculations on cleaned dataset rows...');
      const hypList: HypothesisItem[] = Array.isArray(finalHypOut.hypotheses) ? finalHypOut.hypotheses : [];
      const computedExperiments: ExperimentResultItem[] = hypList.map((h) =>
        runStatisticalTest(cleanedDataset.cleanedRows, finalDataOut, h)
      );
      const expAiRes = await callAgentApi('experiment', project.llmProvider, {
        experiments: computedExperiments.map((e) => ({
          id: e.id,
          hypothesisId: e.hypothesisId,
          testType: e.testType,
          statisticName: e.statisticName,
          testStatistic: e.testStatistic,
          pValue: e.pValue,
          sampleSize: e.sampleSize,
          decision: e.decision,
        })),
      });
      const finalExpOut: ExperimentOutput = {
        experiments: computedExperiments,
        overallSummary: String((expAiRes.output as { overallSummary?: string }).overallSummary || ''),
        providerUsed: expAiRes.providerUsed,
      };
      setExpOut(finalExpOut);
      setAgentStatus('experiment', 'completed');
      await saveProjectArtifact(project.projectId, ownerId, 'experiment', 'completed', finalExpOut.overallSummary, finalExpOut as unknown as Record<string, unknown>);
      await logActivity(ownerId, project.projectId, project.title, 'Experiment Agent', `Executed ${computedExperiments.length} statistical tests`, 'success');
      pushLog('Experiment Agent', 'success', `Completed ${computedExperiments.length} statistical experiment(s) using exact CDF calculations.`);
      setProgress(80);
      await updateProjectStatus(project.projectId, { currentStep: 'critic', progress: 80 });

      // 5. CRITIC AGENT (Objective quality audit & conditional routing check)
      setAgentStatus('critic', 'running');
      pushLog('Critic Agent', 'info', 'Auditing dataset provenance, literature grounding, and statistical validity...');
      const criticRes = await callAgentApi('critic', project.llmProvider, {
        project: projectPayload,
        papers: enrichedPapers,
        dataSummary: {
          sourceType: finalDataOut.sourceType,
          rowCount: finalDataOut.rowCount,
          duplicateCount: finalDataOut.duplicateCount,
          totalMissingBefore: finalDataOut.totalMissingBefore,
          overview: finalDataOut.overview,
        },
        hypotheses: hypList,
        experiments: computedExperiments,
      });
      const finalCriticOut: CriticOutput = {
        ...(criticRes.output as unknown as CriticOutput),
        providerUsed: criticRes.providerUsed,
        fallbackNotice: criticRes.fallbackNotice,
      };
      setCriticOut(finalCriticOut);
      if (finalCriticOut.reviewStatus === 'Needs Revision') {
        setRevisionTriggered(true);
        setAgentStatus('critic', 'needs_revision');
        pushLog('Critic Agent', 'warning', `Flagged ${finalCriticOut.identifiedIssues?.length || 0} issue(s); revision edge highlighted on workflow graph.`);
      } else {
        setAgentStatus('critic', 'completed');
        pushLog('Critic Agent', 'success', `Audit status: ${finalCriticOut.reviewStatus}.`);
      }
      await saveProjectArtifact(project.projectId, ownerId, 'critic', finalCriticOut.reviewStatus === 'Needs Revision' ? 'needs_revision' : 'completed', finalCriticOut.qualitySummary, finalCriticOut as unknown as Record<string, unknown>);
      setProgress(90);
      await updateProjectStatus(project.projectId, { currentStep: 'report', progress: 90, revisionCount: finalCriticOut.reviewStatus === 'Needs Revision' ? 1 : 0 });

      // 6. REPORT AGENT (15-section structured manuscript)
      setAgentStatus('report', 'running');
      pushLog('Report Agent', 'info', 'Compiling 15-section scientific research report with verified references...');
      const repRes = await callAgentApi('report', project.llmProvider, {
        project: projectPayload,
        papers: enrichedPapers,
        dataSummary: finalDataOut.overview,
        hypotheses: hypList,
        experiments: computedExperiments,
        critic: finalCriticOut,
      });
      const references = enrichedPapers.map((p, idx) => ({
        index: idx + 1,
        citation: `${p.authors.join(', ')} (${p.year ?? 'n.d.'}). ${p.title}. ${p.venue}.`,
        url: p.url,
        doi: p.doi,
      }));
      const finalReportOut: ReportOutput = {
        ...(repRes.output as unknown as Omit<ReportOutput, 'generatedAtIso' | 'references'>),
        title: String((repRes.output as { title?: string }).title || project.title),
        generatedAtIso: new Date().toISOString(),
        references,
        providerUsed: repRes.providerUsed,
        fallbackNotice: repRes.fallbackNotice,
      };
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
        paperCount: enrichedPapers.length,
      });
      onProjectUpdated({ status: finalProjStatus, currentStep: 'report', progress: 100, reportGenerated: true, paperCount: enrichedPapers.length });
      await logActivity(ownerId, project.projectId, project.title, 'Report Agent', 'Compiled final scientific report', 'success');
      pushLog('Report Agent', 'success', 'Final 15-section research report ready for preview, PDF, and DOCX download.');
      setProgress(100);
      onActivityLogged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workflow execution failed.';
      setWorkflowError(msg);
      pushLog('Orchestrator', 'error', msg);
      await updateProjectStatus(project.projectId, { status: 'failed', errorMessage: msg });
      onProjectUpdated({ status: 'failed', errorMessage: msg });
      await logActivity(ownerId, project.projectId, project.title, 'Workflow', 'Execution failed', 'error');
      onActivityLogged();
    } finally {
      setRunningPipeline(false);
    }
  }, [project, ownerId, datasetStore, appendLog, setAgentStatus, onProjectUpdated, onActivityLogged]);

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
      const { output: nextDataOut, cleanedDataset } = analyzeDataset(parsed);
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
      appendLog('Data Agent', 'success', `Uploaded and processed "${parsed.fileName}" (${parsed.rowCount} rows). Re-run Experiment Agent to refresh p-values.`);
    } catch (err) {
      setWorkflowError(err instanceof Error ? err.message : 'Dataset upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  // Interactive custom statistical experiment execution on cleaned dataset
  const handleRunCustomTest = async () => {
    if (!datasetStore || !dataOut) return;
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
    };
    const res = runStatisticalTest(datasetStore.cleanedRows, dataOut, fakeHyp, customTest, { x: xCol, y: yCol, groupCol: xCol });
    const nextList = [res, ...(expOut?.experiments || [])];
    const nextOut: ExperimentOutput = {
      experiments: nextList,
      overallSummary: `Updated with custom ${customTest} (${res.statisticName} = ${res.testStatistic}, p = ${res.pValue}).`,
      providerUsed: 'Exact TypeScript Statistical Engine',
    };
    setExpOut(nextOut);
    await saveProjectArtifact(project.projectId, ownerId, 'experiment', 'completed', nextOut.overallSummary, nextOut as unknown as Record<string, unknown>);
    appendLog('Experiment Agent', 'success', `Executed custom ${customTest}: ${res.statisticName} = ${res.testStatistic}, p = ${res.pValue}.`);
  };

  // Regenerate final report independently
  const handleRegenerateReport = async () => {
    setRunningAgent('report');
    setAgentStatus('report', 'running');
    try {
      const papers = litOut?.papers || [];
      const repRes = await callAgentApi('report', project.llmProvider, {
        project: {
          title: project.title,
          domain: project.domain,
          subdomain: project.subdomain,
          researchQuestion: project.researchQuestion,
          description: project.description,
          objectives: project.objectives,
          researchType: project.researchType,
          researchApproach: project.researchApproach,
        },
        papers,
        dataSummary: dataOut?.overview || '',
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
      const nextRep: ReportOutput = {
        ...(repRes.output as unknown as Omit<ReportOutput, 'generatedAtIso' | 'references'>),
        title: String((repRes.output as { title?: string }).title || project.title),
        generatedAtIso: new Date().toISOString(),
        references,
        providerUsed: repRes.providerUsed,
        fallbackNotice: repRes.fallbackNotice,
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

  const completedCount = useMemo(
    () => Object.values(statuses).filter((s) => s === 'completed' || s === 'needs_revision').length,
    [statuses]
  );

  const corrColor = (val: number) => {
    if (val >= 0.7) return 'bg-blue-600 text-white';
    if (val >= 0.35) return 'bg-blue-200 dark:bg-blue-900/70 text-slate-900 dark:text-blue-100';
    if (val <= -0.7) return 'bg-amber-600 text-white';
    if (val <= -0.35) return 'bg-amber-200 dark:bg-amber-900/60 text-slate-900 dark:text-amber-100';
    return 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300';
  };

  return (
    <div className="space-y-6">
      {/* Top workspace header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 no-print">
        <div className="space-y-2 min-w-0">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </button>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {project.title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{project.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{project.researchType}</span>
            <span aria-hidden="true">·</span>
            <span>{project.researchApproach}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{completedCount}/7 agents done</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase">{project.llmProvider}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            disabled={runningPipeline}
            onClick={runFullWorkflow}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            {runningPipeline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {runningPipeline ? 'Running Workflow…' : completedCount > 0 ? 'Re-run Full Workflow' : 'Run 7-Agent Workflow'}
          </button>
          {reportOut && (
            <button
              onClick={() => exportReportToPDF(project, reportOut)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>
          )}
        </div>
      </div>

      {/* Linear workflow progress indicator */}
      <div className="space-y-1.5 no-print">
        <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          <span>Workflow Progress</span>
          <span>{progress}%</span>
        </div>
        <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {workflowError && (
        <div className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-200">
          {workflowError}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800 no-print">
        {[
          { id: 'graph' as WorkspaceTab, label: 'Workflow Graph' },
          ...AGENTS_METADATA.map((a) => ({ id: a.id as WorkspaceTab, label: `0${a.order}. ${a.shortName}` })),
          { id: 'logs' as WorkspaceTab, label: 'Execution Logs' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-600 dark:border-cyan-400 dark:text-cyan-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingArtifacts ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading saved workspace artifacts...
        </div>
      ) : (
        <div className="space-y-6">
          {/* TAB: WORKFLOW GRAPH */}
          {activeTab === 'graph' && (
            <div className="space-y-6">
              <WorkflowGraph
                statuses={statuses}
                revisionTriggered={revisionTriggered}
                onSelectAgent={(id) => setActiveTab(id)}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {AGENTS_METADATA.map((agent) => (
                  <button
                    key={agent.id}
                    onClick={() => setActiveTab(agent.id)}
                    className="text-left bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 hover:border-blue-500 rounded-xl p-4 transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono mb-1.5">
                      <span style={{ color: agent.accentHex }}>Agent 0{agent.order}</span>
                      <span className="capitalize text-slate-500">{statuses[agent.id].replace('_', ' ')}</span>
                    </div>
                    <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">{agent.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{agent.description}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB: 01. RESEARCH LEAD */}
          {activeTab === 'lead' && (
            <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">01. Research Lead Agent</h2>
                {leadOut?.providerUsed && <span className="text-xs font-mono text-slate-400">Engine: {leadOut.providerUsed}</span>}
              </div>
              {!leadOut ? (
                <p className="text-sm text-slate-500">Run the workflow to generate the structured research plan and task assignments.</p>
              ) : (
                <>
                  {leadOut.fallbackNotice && (
                    <div className="text-xs p-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                      {leadOut.fallbackNotice}
                    </div>
                  )}
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">Research Summary</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{leadOut.researchSummary}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">Recommended Methodology</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{leadOut.recommendedMethodology}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Refined Objectives</h3>
                    <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                      {leadOut.refinedObjectives.map((obj, i) => <li key={i}>{obj}</li>)}
                    </ul>
                  </div>
                  <div className="overflow-x-auto">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Structured Research Plan</h3>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-mono">
                          <th className="py-2 pr-4">Phase</th>
                          <th className="py-2 pr-4">Objective</th>
                          <th className="py-2 pr-4">Assigned Agent</th>
                          <th className="py-2">Deliverable</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {leadOut.researchPlan.map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pr-4 font-mono font-medium text-blue-600 dark:text-cyan-400 whitespace-nowrap">{row.phase}</td>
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

          {/* TAB: 02. LITERATURE AGENT */}
          {activeTab === 'literature' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">02. Literature Agent</h2>
                  {litOut && (
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      {litOut.papers.length} real papers · Query: &quot;{litOut.queryUsed}&quot;
                    </span>
                  )}
                </div>
                {!litOut ? (
                  <p className="text-sm text-slate-500">Run the workflow to retrieve real peer-reviewed literature from OpenAlex, Crossref, and Semantic Scholar.</p>
                ) : (
                  <>
                    {litOut.sourceErrors?.length > 0 && (
                      <div className="text-xs p-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                        Partial API notice: {litOut.sourceErrors.join(' | ')}
                      </div>
                    )}
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">Literature Review Synthesis</h3>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{litOut.literatureReview}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Research Gaps Identified</h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                          {litOut.researchGaps.map((g, i) => <li key={i}>{g}</li>)}
                        </ul>
                      </div>
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Common Findings</h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                          {litOut.commonFindings.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {litOut && litOut.papers.length > 0 && (
                <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                  {litOut.papers.map((p, idx) => (
                    <div key={p.id} className="p-5 space-y-1.5">
                      <div className="flex items-start justify-between gap-4">
                        <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          [{idx + 1}] {p.title}
                        </h4>
                        {p.url && (
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline shrink-0"
                          >
                            Source
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {p.authors.join(', ')} · {p.year ?? 'n.d.'} · {p.venue} · <span className="font-mono tabular-nums">{p.citationCount} citations</span> · {p.source}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                        {p.aiSummary || p.abstract}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: 03. DATA AGENT */}
          {activeTab === 'data' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">03. Data Agent</h2>
                    {dataOut && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        {dataOut.fileName} · {dataOut.sourceType === 'synthetic_sample' ? 'Generated Sample Dataset' : 'Uploaded User Dataset (Read-Only Preserved)'}
                      </p>
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-200">
                    <Upload className="w-3.5 h-3.5" />
                    Replace CSV / Excel
                    <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleUploadNewDataset} />
                  </label>
                </div>

                {!dataOut ? (
                  <p className="text-sm text-slate-500">Upload a CSV/Excel dataset or run the workflow to inspect, clean, and analyze records.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {[
                        { l: 'Cleaned Rows', v: dataOut.rowCount },
                        { l: 'Duplicates Removed', v: dataOut.duplicateCount },
                        { l: 'Missing Before', v: dataOut.totalMissingBefore },
                        { l: 'Missing After', v: dataOut.totalMissingAfter },
                      ].map((m) => (
                        <div key={m.l} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                          <div className="text-[11px] text-slate-500">{m.l}</div>
                          <div className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">{m.v}</div>
                        </div>
                      ))}
                    </div>

                    {dataOut.aiInterpretation && (
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{dataOut.aiInterpretation}</p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Cleaning Summary</h3>
                        <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {dataOut.cleaningSummary.map((c, i) => <li key={i}>{c}</li>)}
                        </ul>
                      </div>
                      <div>
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Data Quality Notes</h3>
                        <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {dataOut.dataQualityNotes.map((n, i) => <li key={i}>{n}</li>)}
                        </ul>
                      </div>
                    </div>

                    {/* Descriptive statistics table */}
                    <div className="overflow-x-auto">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Descriptive Statistics</h3>
                      <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-2 pr-3">Column</th>
                            <th className="py-2 pr-3">Type</th>
                            <th className="py-2 pr-3 text-right">Missing</th>
                            <th className="py-2 pr-3 text-right">Mean</th>
                            <th className="py-2 pr-3 text-right">Median</th>
                            <th className="py-2 pr-3 text-right">SD</th>
                            <th className="py-2 pr-3 text-right">Min</th>
                            <th className="py-2 text-right">Max</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {dataOut.columnStats.map((col) => (
                            <tr key={col.name}>
                              <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">{col.name}</td>
                              <td className="py-2 pr-3 text-slate-500">{col.type}</td>
                              <td className="py-2 pr-3 text-right">{col.missingCount} ({col.missingPct}%)</td>
                              <td className="py-2 pr-3 text-right">{col.mean ?? '—'}</td>
                              <td className="py-2 pr-3 text-right">{col.median ?? '—'}</td>
                              <td className="py-2 pr-3 text-right">{col.stdDev ?? '—'}</td>
                              <td className="py-2 pr-3 text-right">{col.min ?? '—'}</td>
                              <td className="py-2 text-right">{col.max ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Pearson Correlation Matrix Heatmap */}
                    {dataOut.correlationMatrix.columns.length >= 2 && (
                      <div className="overflow-x-auto">
                        <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Pearson Correlation Matrix</h3>
                        <table className="text-xs font-mono tabular-nums border-separate border-spacing-1">
                          <thead>
                            <tr>
                              <th />
                              {dataOut.correlationMatrix.columns.map((c) => (
                                <th key={c} className="px-2 py-1 text-left font-normal text-slate-500 max-w-[90px] truncate">{c}</th>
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
                                  <td className="pr-2 py-1 text-slate-500 whitespace-nowrap">{rowCol}</td>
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
          )}

          {/* TAB: 04. HYPOTHESIS AGENT */}
          {activeTab === 'hypothesis' && (
            <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">04. Hypothesis Agent</h2>
              {!hypOut ? (
                <p className="text-sm text-slate-500">Run the workflow to generate testable H0 / H1 hypotheses grounded in literature and dataset columns.</p>
              ) : (
                <>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{hypOut.variableMappingNotes}</p>
                  <div className="space-y-4">
                    {hypOut.hypotheses.map((h) => (
                      <div key={h.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                          <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{h.id} · {h.recommendedTest}</span>
                          <span className="text-slate-500">{h.independentVariable} → {h.dependentVariable}</span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{h.title}</h3>
                        <p className="text-sm text-slate-700 dark:text-slate-200">{h.statement}</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs font-mono">
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                            <span className="text-slate-500 block mb-1">Null Hypothesis (H0)</span>
                            <span className="text-slate-800 dark:text-slate-200">{h.nullHypothesis}</span>
                          </div>
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                            <span className="text-slate-500 block mb-1">Alternative Hypothesis (H1)</span>
                            <span className="text-slate-800 dark:text-slate-200">{h.alternativeHypothesis}</span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">{h.reasoning}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: 05. EXPERIMENT AGENT */}
          {activeTab === 'experiment' && (
            <div className="space-y-6">
              {/* Interactive statistical runner */}
              {dataOut && datasetStore && (
                <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-end gap-4">
                  <div className="min-w-[180px]">
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">Run Statistical Test</label>
                    <select
                      value={customTest}
                      onChange={(e) => setCustomTest(e.target.value as StatisticalTestType)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    >
                      {STATISTICAL_TESTS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="min-w-[150px]">
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">Independent / Group (X)</label>
                    <select
                      value={customX}
                      onChange={(e) => setCustomX(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="">Auto-select</option>
                      {[...dataOut.categoricalColumns, ...dataOut.numericColumns].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="min-w-[150px]">
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">Dependent / Outcome (Y)</label>
                    <select
                      value={customY}
                      onChange={(e) => setCustomY(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="">Auto-select</option>
                      {[...dataOut.numericColumns, ...dataOut.categoricalColumns].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={handleRunCustomTest}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    Compute Test
                  </button>
                </div>
              )}

              {!expOut ? (
                <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-slate-500">
                  Run the workflow to calculate exact test statistics, p-values, confidence intervals, and visualizations.
                </div>
              ) : (
                expOut.experiments.map((exp) => (
                  <div key={exp.id} className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono text-teal-600 dark:text-teal-400">{exp.hypothesisId} · {exp.testType}</span>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                          {exp.variablesUsed.x} {exp.variablesUsed.y ? `vs. ${exp.variablesUsed.y}` : ''}
                        </h3>
                      </div>
                      <span className={`text-xs font-mono font-semibold ${exp.isSignificant ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {exp.decision}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                        <span className="text-slate-500 block">{exp.statisticName}</span>
                        <span className="text-lg font-bold text-slate-900 dark:text-white">{exp.testStatistic}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                        <span className="text-slate-500 block">p-value (α=0.05)</span>
                        <span className="text-lg font-bold text-slate-900 dark:text-white">{exp.pValue}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                        <span className="text-slate-500 block">Sample Size (n)</span>
                        <span className="text-lg font-bold text-slate-900 dark:text-white">{exp.sampleSize}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-800">
                        <span className="text-slate-500 block">{exp.effectSize?.name || '95% CI'}</span>
                        <span className="text-lg font-bold text-slate-900 dark:text-white">
                          {exp.effectSize ? exp.effectSize.value : exp.confidenceInterval ? `[${exp.confidenceInterval.low}, ${exp.confidenceInterval.high}]` : '—'}
                        </span>
                      </div>
                    </div>

                    {exp.chartData.length > 0 && (
                      <div className="h-52 pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          {exp.chartType === 'bar' ? (
                            <BarChart data={exp.chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                              <Tooltip />
                              <Bar dataKey="value" fill="#0D9488" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          ) : (
                            <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                              <XAxis type="number" dataKey="label" name={exp.variablesUsed.x} tick={{ fontSize: 11, fill: '#64748B' }} />
                              <YAxis type="number" dataKey="value" name={exp.variablesUsed.y || 'Y'} tick={{ fontSize: 11, fill: '#64748B' }} />
                              <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                              <Scatter data={exp.chartData.map((d) => ({ ...d, label: Number(d.label) }))} fill="#2563EB" />
                            </ScatterChart>
                          )}
                        </ResponsiveContainer>
                      </div>
                    )}

                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{exp.interpretation}</p>
                    <ul className="list-disc pl-5 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                      {exp.assumptionChecks.map((a, i) => <li key={i}>{a}</li>)}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: 06. CRITIC AGENT */}
          {activeTab === 'critic' && (
            <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">06. Critic Agent</h2>
                {criticOut && (
                  <span className={`text-xs font-mono font-semibold ${criticOut.reviewStatus === 'Needs Revision' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {criticOut.reviewStatus}
                  </span>
                )}
              </div>
              {!criticOut ? (
                <p className="text-sm text-slate-500">Run the workflow for independent quality evaluation and assumption auditing.</p>
              ) : (
                <>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{criticOut.qualitySummary}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="font-mono uppercase text-slate-500 mb-1.5">Data Quality</div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{criticOut.dataQualityEvaluation}</p>
                    </div>
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="font-mono uppercase text-slate-500 mb-1.5">Methodology</div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{criticOut.methodologyEvaluation}</p>
                    </div>
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="font-mono uppercase text-slate-500 mb-1.5">Statistical Validation</div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{criticOut.statisticalValidation}</p>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-2">Identified Issues</h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {criticOut.identifiedIssues.map((iss, idx) => (
                        <div key={idx} className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 mr-2">[{iss.severity}] {iss.area}:</span>
                            <span className="text-slate-700 dark:text-slate-200">{iss.issue}</span>
                          </div>
                          <button
                            onClick={() => setActiveTab(iss.targetAgent)}
                            className="text-blue-600 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0"
                          >
                            Inspect {iss.targetAgent} →
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                    <div>
                      <h3 className="font-mono uppercase tracking-wider text-slate-500 mb-2">Limitations</h3>
                      <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-300">
                        {criticOut.limitations.map((l, i) => <li key={i}>{l}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="font-mono uppercase tracking-wider text-slate-500 mb-2">Improvement Suggestions</h3>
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
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-4 no-print">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <FileText className="w-4 h-4 text-emerald-500" />
                  Final Scientific Research Report
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={runningAgent === 'report'}
                    onClick={handleRegenerateReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {runningAgent === 'report' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Regenerate
                  </button>
                  {reportOut && (
                    <>
                      <button
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                      <button
                        onClick={() => exportReportToPDF(project, reportOut)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PDF
                      </button>
                      <button
                        disabled={exportingDocx}
                        onClick={handleDownloadDOCX}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold"
                      >
                        {exportingDocx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Download DOCX
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!reportOut ? (
                <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-sm text-slate-500">
                  Run the full workflow or click Regenerate to compile the 15-section scientific manuscript.
                </div>
              ) : (
                <article className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 space-y-6 max-w-4xl">
                  <header className="border-b border-slate-200 dark:border-slate-800 pb-5">
                    <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                      {reportOut.title}
                    </h2>
                    <p className="text-xs font-mono text-slate-500 mt-2">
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
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{heading}</h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                        {content || 'Section not available for this run.'}
                      </p>
                    </section>
                  ))}

                  <section className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">15. References</h3>
                    {reportOut.references.length === 0 ? (
                      <p className="text-sm text-slate-500">No external scholarly references retrieved during this run.</p>
                    ) : (
                      <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                        {reportOut.references.map((ref) => (
                          <li key={ref.index}>
                            [{ref.index}] {ref.citation}{' '}
                            {ref.url && (
                              <a href={ref.url} target="_blank" rel="noreferrer" className="text-blue-600 dark:text-cyan-400 hover:underline">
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
            <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-3">Workflow Execution Logs</h2>
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500">Execution events will be recorded here as agents execute.</p>
              ) : (
                <div className="font-mono text-xs divide-y divide-slate-100 dark:divide-slate-800/70">
                  {logs.map((entry, idx) => (
                    <div key={idx} className="py-2 flex flex-wrap gap-x-3 gap-y-1">
                      <span className="text-slate-400 tabular-nums">{entry.timestamp}</span>
                      <span className="font-semibold text-blue-600 dark:text-cyan-400">{entry.agent}</span>
                      <span className={entry.level === 'error' ? 'text-red-500' : entry.level === 'warning' ? 'text-amber-500' : 'text-slate-700 dark:text-slate-300'}>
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
