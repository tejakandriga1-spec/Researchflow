export type LLMProvider = 'gemini' | 'groq' | 'openai' | 'anthropic' | 'offline';

export type ResearchType = 'Quantitative' | 'Qualitative' | 'Mixed Methods';

export type ResearchApproach =
  | 'Experimental'
  | 'Observational'
  | 'Descriptive'
  | 'Exploratory'
  | 'Comparative'
  | 'Correlational';

export type ProjectStatus = 'draft' | 'running' | 'completed' | 'failed' | 'needs_revision';

export type AgentId =
  | 'lead'
  | 'literature'
  | 'data'
  | 'hypothesis'
  | 'experiment'
  | 'critic'
  | 'report';

export type AgentStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'needs_revision';

export interface AgentMeta {
  id: AgentId;
  order: number;
  name: string;
  shortName: string;
  role: string;
  description: string;
  accentHex: string;
}

export const AGENTS_METADATA: AgentMeta[] = [
  {
    id: 'lead',
    order: 1,
    name: 'Research Lead Agent',
    shortName: 'Lead',
    role: 'Main research coordinator',
    description: 'Decomposes the research problem, defines methodology, coordinates parallel execution, and tracks quality gates.',
    accentHex: '#0F2747',
  },
  {
    id: 'literature',
    order: 2,
    name: 'Literature Agent',
    shortName: 'Literature',
    role: 'Scientific literature specialist',
    description: 'Retrieves real peer-reviewed papers from OpenAlex, Crossref, and Semantic Scholar to synthesize gaps.',
    accentHex: '#1D4ED8',
  },
  {
    id: 'data',
    order: 3,
    name: 'Data Agent',
    shortName: 'Data',
    role: 'Dataset processing specialist',
    description: 'Audits CSV/Excel datasets, cleans missing values non-destructively, computes descriptive stats and correlations.',
    accentHex: '#0891B2',
  },
  {
    id: 'hypothesis',
    order: 4,
    name: 'Hypothesis Agent',
    shortName: 'Hypothesis',
    role: 'Research hypothesis specialist',
    description: 'Formulates testable null (H0) and alternative (H1) hypotheses grounded in retrieved literature and data columns.',
    accentHex: '#6D28D9',
  },
  {
    id: 'experiment',
    order: 5,
    name: 'Experiment Agent',
    shortName: 'Experiment',
    role: 'Statistical experimentation specialist',
    description: 'Runs exact T-tests, ANOVA, Chi-square, Pearson, Spearman, and OLS regression directly on cleaned dataset values.',
    accentHex: '#0D9488',
  },
  {
    id: 'critic',
    order: 6,
    name: 'Critic Agent',
    shortName: 'Critic',
    role: 'Research quality evaluator',
    description: 'Performs evidence-based auditing across methodology, assumptions, p-values, and triggers revisions when needed.',
    accentHex: '#D97706',
  },
  {
    id: 'report',
    order: 7,
    name: 'Report Agent',
    shortName: 'Report',
    role: 'Final scientific report specialist',
    description: 'Compiles all verified agent findings, statistical tables, critic reviews, and real citations into PDF/DOCX reports.',
    accentHex: '#047857',
  },
];

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  photoURL?: string;
  institution?: string;
  roleTitle?: string;
  preferredProvider: LLMProvider;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchProject {
  projectId: string;
  ownerId: string;
  title: string;
  domain: string;
  subdomain?: string;
  researchQuestion: string;
  description?: string;
  objectives?: string;
  researchType: ResearchType;
  researchApproach: ResearchApproach;
  llmProvider: LLMProvider;
  status: ProjectStatus;
  currentStep?: string;
  progress: number;
  paperCount: number;
  hasDataset: boolean;
  datasetName?: string;
  datasetRowCount?: number;
  datasetColCount?: number;
  reportGenerated: boolean;
  revisionCount?: number;
  errorMessage?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaperFigure {
  url: string;
  thumbUrl: string;
  caption: string;
  attribution: string;
  license: string;
  sourceUrl: string;
  sourceName: 'Wikimedia Commons';
  title: string;
}

export interface PaperRecord {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  abstract: string;
  venue: string;
  citationCount: number;
  doi?: string;
  url: string;
  source: 'OpenAlex' | 'Crossref' | 'Semantic Scholar' | 'Europe PMC';
  aiSummary?: string;
  objectives?: string;
  methodology?: string;
  findings?: string;
  relevance?: string;
  figure?: PaperFigure | null;
}

export interface LeadOutput {
  researchSummary: string;
  researchPlan: { phase: string; objective: string; assignedAgent: string; deliverable: string }[];
  refinedObjectives: string[];
  recommendedMethodology: string;
  taskAssignments: { agent: string; task: string; dependsOn: string[] }[];
  providerUsed?: string;
  fallbackNotice?: string;
}

export interface LiteratureOutput {
  queryUsed: string;
  papers: PaperRecord[];
  sourcesQueried: string[];
  sourceErrors: string[];
  literatureReview: string;
  commonFindings: string[];
  methodologyComparison: string;
  researchGaps: string[];
  limitationsOfExistingWork: string[];
  providerUsed?: string;
  fallbackNotice?: string;
}

export interface ColumnStats {
  name: string;
  type: 'numeric' | 'categorical' | 'boolean' | 'date';
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  min?: number;
  max?: number;
  q1?: number;
  q3?: number;
  topValues?: { value: string; count: number }[];
}

export interface DatasetStore {
  fileName: string;
  sourceType: 'uploaded' | 'synthetic_sample' | 'none';
  rowCount: number;
  colCount: number;
  columns: string[];
  rawPreview: Record<string, string | number | null>[];
  cleanedRows: Record<string, string | number | null>[];
  isSampleGenerated: boolean;
}

export interface OutlierSummaryItem {
  column: string;
  count: number;
  lowerFence: number;
  upperFence: number;
}

export interface DataOutput {
  overview: string;
  fileName: string;
  sourceType: 'uploaded' | 'synthetic_sample' | 'none';
  hasDataset?: boolean;
  rowCount: number;
  originalRowCount: number;
  duplicateCount: number;
  totalMissingBefore: number;
  totalMissingAfter: number;
  cleaningSummary: string[];
  columnStats: ColumnStats[];
  correlationMatrix: {
    columns: string[];
    rows: { column: string; values: number[] }[];
    /** Optional legacy field for reading any older in-memory/saved structure */
    values?: number[][];
  };
  numericColumns: string[];
  categoricalColumns: string[];
  excludedIdentifierColumns?: string[];
  constantColumns?: string[];
  invalidNumericNotes?: string[];
  outlierSummary?: OutlierSummaryItem[];
  suitabilityAssessment?: string;
  previewRows: Record<string, string | number | null>[];
  dataQualityNotes: string[];
  aiInterpretation?: string;
  providerUsed?: string;
}

export type StatisticalTestType =
  | 'Independent T-test'
  | 'Paired T-test'
  | 'Chi-square Test'
  | 'ANOVA'
  | 'Pearson Correlation'
  | 'Spearman Correlation'
  | 'Linear Regression';

export interface HypothesisItem {
  id: string;
  title: string;
  statement: string;
  nullHypothesis: string;
  alternativeHypothesis: string;
  independentVariable: string;
  dependentVariable: string;
  expectedRelationship: string;
  recommendedTest: StatisticalTestType;
  reasoning: string;
  testable?: boolean;
  untestableReason?: string;
}

export interface HypothesisOutput {
  hypotheses: HypothesisItem[];
  variableMappingNotes: string;
  providerUsed?: string;
  fallbackNotice?: string;
}

export interface ExperimentResultItem {
  id: string;
  hypothesisId: string;
  testType: StatisticalTestType;
  variablesUsed: { x: string; y?: string; groupCol?: string };
  sampleSize: number;
  statisticName: string;
  testStatistic: number;
  pValue: number;
  degreesOfFreedom?: number | string;
  confidenceInterval?: { low: number; high: number; level: string };
  effectSize?: { name: string; value: number };
  alpha: number;
  isSignificant: boolean;
  decision: 'Reject H0' | 'Fail to Reject H0' | 'Test Unsuitable';
  assumptionChecks: string[];
  unsuitableReason?: string;
  alternativeSuggested?: StatisticalTestType;
  details: Record<string, string | number>;
  chartData: { label: string; value: number; secondary?: number; group?: string }[];
  chartType: 'bar' | 'scatter' | 'line';
  interpretation: string;
  evidencePairKey?: string;
  nonIndependentWith?: string[];
  adjustedPValueHolm?: number;
  adjustedDecisionHolm?: 'Reject H0' | 'Fail to Reject H0' | 'Test Unsuitable';
  exactVariableMatch?: boolean;
}

export interface ExperimentOutput {
  experiments: ExperimentResultItem[];
  overallSummary: string;
  independentTestsCount?: number;
  significantTestsCount?: number;
  significantIndependentCount?: number;
  multipleTestingNote?: string;
  providerUsed?: string;
}

export interface CriticValidationCheck {
  check: string;
  passed: boolean;
  note: string;
}

export interface CriticOutput {
  reviewStatus: 'Approved' | 'Approved with Limitations' | 'Needs Revision';
  qualitySummary: string;
  dataQualityEvaluation: string;
  methodologyEvaluation: string;
  statisticalValidation: string;
  identifiedIssues: { severity: 'High' | 'Medium' | 'Low'; area: string; issue: string; targetAgent: AgentId }[];
  limitations: string[];
  improvementSuggestions: string[];
  unverifiableClaims: string[];
  revisionTargets: AgentId[];
  revisionInstructions?: string[];
  multipleTestingSummary?: string;
  independentTestsCount?: number;
  significantTestsCount?: number;
  significantIndependentCount?: number;
  validationChecks?: CriticValidationCheck[];
  providerUsed?: string;
  fallbackNotice?: string;
}

export interface ReportValidationSummary {
  passed: boolean;
  checks: { label: string; passed: boolean; detail: string }[];
  warnings: string[];
}

export interface ReportOutput {
  title: string;
  generatedAtIso: string;
  abstract: string;
  introduction: string;
  problemStatement: string;
  researchObjectives: string;
  literatureReview: string;
  researchGap: string;
  researchMethodology: string;
  datasetDescription: string;
  hypothesisSection: string;
  experimentalResults: string;
  discussion: string;
  criticEvaluation: string;
  conclusion: string;
  limitations: string;
  references: { index: number; citation: string; url?: string; doi?: string }[];
  validationReport?: ReportValidationSummary;
  providerUsed?: string;
  fallbackNotice?: string;
}

export interface ProjectArtifact {
  artifactId: AgentId | 'dataset' | 'workflowLogs';
  projectId: string;
  ownerId: string;
  agentStatus: AgentStatus;
  summary?: string;
  payload?: Record<string, unknown>;
  updatedAt?: unknown;
}

export interface ActivityLog {
  logId: string;
  ownerId: string;
  projectId: string;
  projectTitle?: string;
  agentName: string;
  action: string;
  status: 'info' | 'success' | 'warning' | 'error';
  createdAt?: unknown;
}

export interface WorkflowLogEntry {
  timestamp: string;
  agent: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}
