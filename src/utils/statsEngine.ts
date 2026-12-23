import {
  ColumnStats,
  DataOutput,
  DatasetStore,
  ExperimentResultItem,
  HypothesisItem,
  OutlierSummaryItem,
  ReportOutput,
  ReportValidationSummary,
  StatisticalTestType,
} from '../types/research';

export interface ResearchContextInput {
  title?: string;
  domain?: string;
  researchQuestion?: string;
  description?: string;
  objectives?: string;
  researchType?: string;
  researchApproach?: string;
}

// --- Exact Mathematical Distribution Helpers (zero mock values!) ---

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  let x = p[0];
  const t = z - 1;
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (t + i);
  }
  const w = t + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (t + 0.5) * Math.log(w) - w + Math.log(x);
}

function betacf(x: number, a: number, b: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regIncBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(x, a, b)) / a;
  }
  return 1 - (bt * betacf(1 - x, b, a)) / b;
}

function regLowerGamma(a: number, x: number): number {
  if (x <= 0) return 0;
  const gln = logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let del = 1 / a;
    let sum = del;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) {
        return sum * Math.exp(-x + a * Math.log(x) - gln);
      }
    }
    return sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
}

function studentTTwoTailedP(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  const x = df / (df + tAbs * tAbs);
  return Math.max(0, Math.min(1, regIncBeta(x, df / 2, 0.5)));
}

function fDistPValue(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return Math.max(0, Math.min(1, regIncBeta(x, df2 / 2, df1 / 2)));
}

function chiSquarePValue(chi2: number, df: number): number {
  if (!Number.isFinite(chi2) || chi2 <= 0 || df <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - regLowerGamma(df / 2, chi2 / 2)));
}

function tCriticalApprox(df: number): number {
  // Two-tailed alpha = 0.05 accurate approximation via Cornish-Fisher expansion
  if (df <= 1) return 12.706;
  if (df === 2) return 4.303;
  if (df === 3) return 3.182;
  if (df === 4) return 2.776;
  if (df === 5) return 2.571;
  if (df <= 10) return 2.228 + (10 - df) * 0.068;
  const z = 1.959964;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df * df);
}

// --- Core Descriptive Helpers ---

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).trim().replace(/,/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function variance(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / (arr.length - 1);
}

function stdDev(arr: number[]): number {
  return Math.sqrt(variance(arr));
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function round(v: number, d = 4): number {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

function pearsonR(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  return denom === 0 ? 0 : num / denom;
}

function rankArray(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array(vals.length).fill(0);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j < indexed.length - 1 && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

// --- Sample Dataset Generator (when user has no dataset) ---

export function generateSampleDataset(domain: string, title: string): DatasetStore {
  const lower = `${domain} ${title}`.toLowerCase();
  let columns: string[] = [];
  let rows: Record<string, string | number | null>[] = [];
  let fileName = 'generated_research_sample.csv';

  // Deterministic pseudo-random seeded from title length & domain chars so reproducible!
  let seed = (title.length * 131 + domain.length * 37 + 7919) % 2147483647;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const randNorm = (mu = 0, sigma = 1) => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return mu + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  if (lower.includes('health') || lower.includes('medical') || lower.includes('clinical') || lower.includes('patient') || lower.includes('bio')) {
    fileName = 'clinical_trial_sample.csv';
    columns = ['patient_id', 'study_group', 'age_years', 'baseline_score', 'followup_score', 'biomarker_level', 'adherence_pct', 'outcome_class'];
    for (let i = 1; i <= 120; i++) {
      const group = i % 2 === 0 ? 'Intervention' : 'Control';
      const age = Math.round(Math.max(22, Math.min(78, randNorm(49, 12))));
      const baseline = round(Math.max(25, Math.min(95, randNorm(58, 11))), 1);
      const adherence = round(Math.max(45, Math.min(100, randNorm(82, 10))), 1);
      const delta = group === 'Intervention' ? 11.5 + (adherence - 80) * 0.18 + randNorm(0, 5.5) : 2.3 + randNorm(0, 5.2);
      const followup = round(Math.max(20, Math.min(100, baseline + delta)), 1);
      const biomarker = round(Math.max(0.8, 14.2 - delta * 0.25 + randNorm(0, 1.9)), 2);
      rows.push({
        patient_id: `PT-${1000 + i}`,
        study_group: group,
        age_years: age,
        baseline_score: i % 23 === 0 ? null : baseline,
        followup_score: followup,
        biomarker_level: biomarker,
        adherence_pct: adherence,
        outcome_class: followup - baseline >= 7 ? 'Improved' : 'Stable',
      });
    }
  } else if (lower.includes('edu') || lower.includes('student') || lower.includes('learn') || lower.includes('school')) {
    fileName = 'education_outcomes_sample.csv';
    columns = ['student_id', 'teaching_mode', 'study_hours_week', 'pre_test_score', 'post_test_score', 'attendance_pct', 'satisfaction_rating', 'pass_status'];
    for (let i = 1; i <= 120; i++) {
      const mode = i % 3 === 0 ? 'AI-Assisted' : i % 3 === 1 ? 'Blended' : 'Traditional';
      const hours = round(Math.max(2, Math.min(28, randNorm(mode === 'AI-Assisted' ? 11.5 : 10, 3.2))), 1);
      const attendance = round(Math.max(55, Math.min(100, randNorm(84, 9))), 1);
      const pre = round(Math.max(32, Math.min(88, randNorm(60, 10))), 1);
      const boost = (mode === 'AI-Assisted' ? 14.2 : mode === 'Blended' ? 9.8 : 4.5) + hours * 0.65 + (attendance - 80) * 0.14 + randNorm(0, 4.8);
      const post = round(Math.max(35, Math.min(100, pre + boost)), 1);
      rows.push({
        student_id: `ST-${200 + i}`,
        teaching_mode: mode,
        study_hours_week: i % 19 === 0 ? null : hours,
        pre_test_score: pre,
        post_test_score: post,
        attendance_pct: attendance,
        satisfaction_rating: round(Math.max(1, Math.min(5, 2.8 + boost * 0.08 + randNorm(0, 0.5))), 1),
        pass_status: post >= 68 ? 'Pass' : 'Review',
      });
    }
  } else if (lower.includes('climate') || lower.includes('energy') || lower.includes('solar') || lower.includes('env') || lower.includes('carbon')) {
    fileName = 'environmental_telemetry_sample.csv';
    columns = ['station_id', 'region_type', 'ambient_temp_c', 'humidity_pct', 'energy_output_kwh', 'baseline_output_kwh', 'co2_offset_kg', 'efficiency_tier'];
    for (let i = 1; i <= 120; i++) {
      const region = i % 2 === 0 ? 'Smart-Grid' : 'Conventional';
      const temp = round(randNorm(24, 6.5), 1);
      const hum = round(Math.max(20, Math.min(95, randNorm(56, 14))), 1);
      const baseOut = round(Math.max(180, randNorm(340, 42)), 1);
      const out = round(baseOut + (region === 'Smart-Grid' ? 68 : 8) + temp * 3.1 - hum * 0.9 + randNorm(0, 18), 1);
      const co2 = round(out * 0.42 + randNorm(0, 8), 2);
      rows.push({
        station_id: `ZN-${300 + i}`,
        region_type: region,
        ambient_temp_c: temp,
        humidity_pct: i % 21 === 0 ? null : hum,
        energy_output_kwh: out,
        baseline_output_kwh: baseOut,
        co2_offset_kg: co2,
        efficiency_tier: out >= 410 ? 'High' : 'Standard',
      });
    }
  } else {
    fileName = 'experimental_benchmark_sample.csv';
    columns = ['trial_id', 'cohort_group', 'input_intensity', 'baseline_metric', 'measured_metric', 'resource_cost', 'latency_ms', 'benchmark_result'];
    for (let i = 1; i <= 120; i++) {
      const group = i % 3 === 0 ? 'Proposed-Model' : i % 3 === 1 ? 'Hybrid' : 'Baseline';
      const intensity = round(Math.max(10, Math.min(100, randNorm(55, 18))), 1);
      const base = round(Math.max(40, Math.min(85, randNorm(62, 8))), 2);
      const gain = (group === 'Proposed-Model' ? 16.5 : group === 'Hybrid' ? 10.2 : 3.1) + intensity * 0.14 + randNorm(0, 4.1);
      const measured = round(Math.max(38, Math.min(100, base + gain)), 2);
      const latency = round(Math.max(12, 68 - (group === 'Proposed-Model' ? 18 : 4) + intensity * 0.35 + randNorm(0, 6)), 1);
      rows.push({
        trial_id: `TR-${100 + i}`,
        cohort_group: group,
        input_intensity: intensity,
        baseline_metric: i % 24 === 0 ? null : base,
        measured_metric: measured,
        resource_cost: round(Math.max(5, 14 + intensity * 0.28 + randNorm(0, 2.5)), 2),
        latency_ms: latency,
        benchmark_result: measured >= 75 ? 'Target-Met' : 'Below-Target',
      });
    }
  }

  return {
    fileName,
    sourceType: 'synthetic_sample',
    rowCount: rows.length,
    colCount: columns.length,
    columns,
    rawPreview: rows.slice(0, 12),
    cleanedRows: rows,
    isSampleGenerated: true,
  };
}

// --- Identifier, Constant & No-Dataset Helpers ---

const ID_HEADER_REGEX = /(?:^|[\s_-])(id|ids|uid|uuid|guid|roll[\s_-]?no|roll[\s_-]?num(?:ber)?|s[\s_-]?no|sr[\s_-]?no|serial(?:[\s_-]?no|[\s_-]?num(?:ber)?)?|index|idx|unnamed:\s*0|record[\s_-]?(?:id|no|num)|row[\s_-]?(?:id|no|num)|subject[\s_-]?(?:id|code|no)|participant[\s_-]?(?:id|code|no)|student[\s_-]?(?:id|code|no)|patient[\s_-]?(?:id|code|no)|user[\s_-]?(?:id|code)|employee[\s_-]?(?:id|code)|sample[\s_-]?(?:id|code)|station[\s_-]?(?:id|code)|trial[\s_-]?(?:id|code)|case[\s_-]?(?:id|no)|code)(?:$|[\s_-])/i;

export function isIdentifierColumnName(colName: string): boolean {
  const normalized = colName.trim();
  if (!normalized) return true;
  if (/^id$/i.test(normalized) || /(_id|id$)/i.test(normalized)) return true;
  if (/^unnamed:\s*\d+$/i.test(normalized)) return true;
  return ID_HEADER_REGEX.test(normalized);
}

const MEASUREMENT_HEADER_REGEX = /(?:^|[\s_-])(hour|hours|hrs|min|mins|minute|minutes|sec|secs|day|days|week|weeks|month|months|year|years|age|score|scores|mark|marks|grade|grades|gpa|cgpa|temp|temperature|rain|rainfall|yield|weight|height|bmi|price|cost|salary|income|revenue|profit|spend|pct|percent|percentage|rate|ratio|rating|level|duration|distance|area|volume|size|dose|count|qty|quantity|latency|time|accuracy|error|loss|sleep|study|attendance|step|steps|pulse|glucose)(?:$|[\s_-])/i;

function isSequentialIntegerSeries(nums: number[]): boolean {
  if (nums.length < 10) return false;
  if (!nums.every((n) => Number.isInteger(n))) return false;
  const sorted = [...nums].sort((a, b) => a - b);
  // Only treat as row/serial number if it starts at 0 or 1 (or >= 1000) and steps strictly by 1
  if (sorted[0] !== 0 && sorted[0] !== 1 && sorted[0] < 1000) return false;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] !== 1) return false;
  }
  return true;
}

export function detectIdentifierColumn(
  colName: string,
  nonEmptyValues: (string | number)[]
): { isId: boolean; reason?: string } {
  if (isIdentifierColumnName(colName)) {
    return { isId: true, reason: `header "${colName}" matches identifier/serial pattern` };
  }
  if (nonEmptyValues.length < 5) return { isId: false };
  const uniqueStrings = new Set(nonEmptyValues.map((v) => String(v).trim()));
  const allUnique = uniqueStrings.size === nonEmptyValues.length;
  if (!allUnique) return { isId: false };

  const parsedNums = nonEmptyValues.map((v) => toNumber(v));
  const allNumeric = parsedNums.every((n) => n !== null);
  if (
    allNumeric &&
    !MEASUREMENT_HEADER_REGEX.test(colName) &&
    isSequentialIntegerSeries(parsedNums as number[])
  ) {
    return { isId: true, reason: `values form a strictly sequential integer series (1-step increment)` };
  }

  // Unique alphanumeric code strings like "PT-1001", "ST_01", "ABC123" (not prose or numeric metrics)
  if (!allNumeric) {
    const codeLikeCount = nonEmptyValues.filter((v) => /^[A-Za-z]{1,6}[-_]?\d{1,10}$/.test(String(v).trim())).length;
    if (codeLikeCount / nonEmptyValues.length >= 0.85) {
      return { isId: true, reason: `100% unique alphanumeric code pattern` };
    }
  }
  return { isId: false };
}

export function createNoDatasetOutput(researchContext?: ResearchContextInput): DataOutput {
  const ctxNote = researchContext?.researchQuestion
    ? ` No empirical dataset was uploaded to evaluate "${researchContext.researchQuestion}".`
    : ' No empirical dataset was uploaded.';
  return {
    overview: `Not available — no dataset uploaded.${ctxNote} No empirical data or statistical results were fabricated.`,
    fileName: 'Not available',
    sourceType: 'none',
    hasDataset: false,
    rowCount: 0,
    originalRowCount: 0,
    duplicateCount: 0,
    totalMissingBefore: 0,
    totalMissingAfter: 0,
    cleaningSummary: ['No dataset uploaded; cleaning pipeline skipped.'],
    columnStats: [],
    correlationMatrix: { columns: [], rows: [] },
    numericColumns: [],
    categoricalColumns: [],
    excludedIdentifierColumns: [],
    constantColumns: [],
    invalidNumericNotes: [],
    outlierSummary: [],
    suitabilityAssessment: 'Not available — upload a CSV, TSV, XLSX, or XLS dataset to run exploratory data analysis and statistical hypothesis testing.',
    previewRows: [],
    dataQualityNotes: [
      'No dataset was uploaded for this project.',
      'To preserve scientific integrity, ResearchFlow AI does not generate synthetic empirical data or run fabricated statistical tests when no file is provided.',
    ],
  };
}

// --- Domain-Agnostic Semantic Column & Variable Matching ---

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'on', 'in', 'to', 'for', 'and', 'or', 'is', 'are', 'was', 'were',
  'by', 'with', 'from', 'at', 'as', 'into', 'across', 'between', 'among', 'how', 'does', 'do',
  'what', 'which', 'whether', 'impact', 'effect', 'effects', 'influence', 'role', 'relationship',
  'correlation', 'association', 'difference', 'differences', 'comparison', 'compare', 'study',
  'analysis', 'evaluating', 'investigating', 'examining', 'affect', 'affects', 'predict', 'predicts',
  'using', 'based', 'data', 'dataset', 'research', 'project', 'students', 'student', 'out', 'per',
]);

const CONCEPT_GROUPS: string[][] = [
  ['sleep', 'rest', 'nap', 'slumber', 'bedtime', 'duration', 'hours', 'hrs'],
  ['exam', 'mark', 'marks', 'score', 'scores', 'grade', 'grades', 'gpa', 'cgpa', 'academic', 'performance', 'achievement', 'test', 'result', 'results'],
  ['study', 'prep', 'preparation', 'revision', 'homework', 'learning'],
  ['attendance', 'presence', 'absent', 'absence'],
  ['age', 'years', 'old'],
  ['income', 'salary', 'wage', 'revenue', 'earning', 'earnings', 'profit', 'cost', 'price', 'spend', 'spending', 'budget'],
  ['yield', 'harvest', 'production', 'output', 'crop'],
  ['rain', 'rainfall', 'precipitation', 'water', 'irrigation', 'moisture', 'humidity'],
  ['temp', 'temperature', 'heat', 'thermal', 'climate', 'weather'],
  ['soil', 'fertilizer', 'nutrient', 'nitrogen', 'ph'],
  ['health', 'clinical', 'patient', 'bmi', 'bp', 'pressure', 'glucose', 'cholesterol', 'biomarker', 'symptom', 'recovery', 'survival', 'mortality', 'heart'],
  ['exercise', 'workout', 'activity', 'steps', 'fitness', 'physical'],
  ['stress', 'anxiety', 'depression', 'wellbeing', 'mental', 'mood'],
  ['screen', 'phone', 'mobile', 'social', 'media', 'internet', 'gaming', 'usage'],
  ['latency', 'time', 'speed', 'runtime', 'throughput', 'delay', 'duration'],
  ['accuracy', 'precision', 'recall', 'f1', 'auc', 'error', 'loss', 'rmse', 'mae'],
  ['satisfaction', 'rating', 'sentiment', 'feedback', 'engagement', 'retention'],
  ['group', 'category', 'type', 'class', 'mode', 'method', 'treatment', 'region', 'department', 'gender', 'sex', 'diet', 'soil_type', 'teaching_mode'],
];

function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function tokenizeColumn(col: string): string[] {
  return col
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t !== 'out' && t !== 'of' && t !== 'the' && t !== 'in');
}

function simpleStem(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function conceptScore(phraseTokens: string[], colName: string): number {
  if (phraseTokens.length === 0) return 0;
  const colTokens = tokenizeColumn(colName);
  if (colTokens.length === 0) return 0;

  let score = 0;
  for (const pt of phraseTokens) {
    const pStem = simpleStem(pt);
    for (const ct of colTokens) {
      const cStem = simpleStem(ct);
      if (pt === ct) {
        score += 4;
      } else if (pStem === cStem) {
        score += 3;
      } else if ((pt.length >= 4 && ct.includes(pt)) || (ct.length >= 4 && pt.includes(ct))) {
        score += 2;
      } else {
        const sharedConcept = CONCEPT_GROUPS.some(
          (group) => group.includes(pt) && group.includes(ct)
        );
        if (sharedConcept) score += 1.6;
      }
    }
  }
  return score;
}

export interface InferredVariableRoles {
  independentVariable: string | null;
  dependentVariable: string | null;
  intent: 'effect_or_impact' | 'relationship' | 'group_difference' | 'prediction' | 'general';
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
}

export function inferVariablesFromQuestion(
  researchContext: ResearchContextInput,
  numericColumns: string[],
  categoricalColumns: string[],
  excludedIdentifierColumns: string[] = []
): InferredVariableRoles {
  const validCols = [...numericColumns, ...categoricalColumns].filter(
    (c) => !excludedIdentifierColumns.includes(c)
  );
  if (validCols.length < 2) {
    return {
      independentVariable: validCols[0] || null,
      dependentVariable: null,
      intent: 'general',
      confidence: 'low',
      reasoning: validCols.length === 0
        ? 'No eligible non-identifier columns are available in the dataset.'
        : 'Only one eligible non-identifier column is available; bivariate testing requires at least two variables.',
    };
  }

  const questionText = [
    researchContext.researchQuestion || '',
    researchContext.title || '',
  ].filter(Boolean).join('. ');
  const fallbackContext = `${researchContext.description || ''} ${researchContext.objectives || ''}`.trim();

  // Extract explicit IV / DV phrases when question follows standard scientific phrasing
  let ivPhrase = '';
  let dvPhrase = '';
  let intent: InferredVariableRoles['intent'] = 'general';

  const impactMatch = questionText.match(
    /(?:impact|effect|influence|role|consequence)\s+of\s+([^,.;?]+?)\s+(?:on|upon|in|for|toward|towards)\s+([^,.;?]+)/i
  );
  const diffMatch = questionText.match(
    /(?:difference|differences|comparison|compare|variation)\s+(?:in|of)\s+([^,.;?]+?)\s+(?:across|between|among|by)\s+([^,.;?]+)/i
  );
  const predictMatch = questionText.match(
    /(?:predict|forecast|estimate|model)\s+([^,.;?]+?)\s+(?:from|using|with|based on)\s+([^,.;?]+)/i
  );
  const relMatch = questionText.match(
    /(?:relationship|correlation|association|link)\s+between\s+([^,.;?]+?)\s+and\s+([^,.;?]+)/i
  );

  if (impactMatch) {
    ivPhrase = impactMatch[1].trim();
    dvPhrase = impactMatch[2].trim();
    intent = 'effect_or_impact';
  } else if (diffMatch) {
    dvPhrase = diffMatch[1].trim();
    ivPhrase = diffMatch[2].trim();
    intent = 'group_difference';
  } else if (predictMatch) {
    dvPhrase = predictMatch[1].trim();
    ivPhrase = predictMatch[2].trim();
    intent = 'prediction';
  } else if (relMatch) {
    ivPhrase = relMatch[1].trim();
    dvPhrase = relMatch[2].trim();
    intent = 'relationship';
  }

  const ivTokens = tokenizeText(ivPhrase || questionText);
  const dvTokens = tokenizeText(dvPhrase || questionText);
  const allTokens = tokenizeText(`${questionText} ${fallbackContext}`);

  const bestFor = (tokens: string[], pool: string[], exclude?: string) => {
    const scored = pool
      .filter((c) => c !== exclude)
      .map((c) => ({ col: c, score: conceptScore(tokens, c) }))
      .sort((a, b) => b.score - a.score);
    return scored[0] || { col: pool.find((c) => c !== exclude) || pool[0], score: 0 };
  };

  if (ivPhrase && dvPhrase) {
    const topIv = bestFor(ivTokens, validCols);
    const topDv = bestFor(dvTokens, validCols, topIv.col);
    const altDv = bestFor(dvTokens, validCols);
    const altIv = bestFor(ivTokens, validCols, altDv.col);

    // Choose assignment with highest combined semantic alignment
    const choiceA = { iv: topIv.col, dv: topDv.col, total: topIv.score + topDv.score };
    const choiceB = { iv: altIv.col, dv: altDv.col, total: altIv.score + altDv.score };
    const chosen = choiceB.total > choiceA.total ? choiceB : choiceA;

    if (chosen.total > 0) {
      return {
        independentVariable: chosen.iv,
        dependentVariable: chosen.dv,
        intent,
        confidence: chosen.total >= 6 ? 'high' : 'medium',
        reasoning: `Matched research phrasing ("${ivPhrase}" → "${dvPhrase}") directly to non-identifier dataset columns "${chosen.iv}" (IV) and "${chosen.dv}" (DV).`,
      };
    }
  }

  // Fallback: score all eligible columns against full question + description
  const scoredAll = validCols
    .map((col) => ({ col, score: conceptScore(allTokens, col), isNum: numericColumns.includes(col) }))
    .sort((a, b) => b.score - a.score);

  if (scoredAll.length >= 2 && scoredAll[0].score > 0) {
    const first = scoredAll[0];
    const second = scoredAll[1];
    // For group comparison, prefer categorical as IV and numeric as DV
    if (categoricalColumns.includes(first.col) && numericColumns.includes(second.col)) {
      return {
        independentVariable: first.col,
        dependentVariable: second.col,
        intent: 'group_difference',
        confidence: 'medium',
        reasoning: `Selected categorical factor "${first.col}" (IV) and numeric outcome "${second.col}" (DV) from semantic overlap with the research question.`,
      };
    }
    if (categoricalColumns.includes(second.col) && numericColumns.includes(first.col)) {
      return {
        independentVariable: second.col,
        dependentVariable: first.col,
        intent: 'group_difference',
        confidence: 'medium',
        reasoning: `Selected categorical factor "${second.col}" (IV) and numeric outcome "${first.col}" (DV) from semantic overlap with the research question.`,
      };
    }
    return {
      independentVariable: first.col,
      dependentVariable: second.col,
      intent,
      confidence: first.score + second.score >= 5 ? 'medium' : 'low',
      reasoning: `Matched "${first.col}" and "${second.col}" using token overlap with the research question and objectives.`,
    };
  }

  // Ultimate neutral fallback when headers have no lexical overlap with the question
  const dvFallback = numericColumns[numericColumns.length - 1] || validCols[validCols.length - 1];
  const ivFallback =
    categoricalColumns.find((c) => c !== dvFallback) ||
    numericColumns.find((c) => c !== dvFallback) ||
    validCols.find((c) => c !== dvFallback) ||
    validCols[0];

  return {
    independentVariable: ivFallback,
    dependentVariable: dvFallback,
    intent,
    confidence: 'low',
    reasoning: `No strong lexical match found between question terms and column headers; tentatively paired "${ivFallback}" (IV) with "${dvFallback}" (DV) excluding identifier/constant columns.`,
  };
}

export function isObservationalOrCorrelational(approach?: string, researchType?: string): boolean {
  const a = (approach || '').toLowerCase();
  const t = (researchType || '').toLowerCase();
  if (a.includes('correlational') || a.includes('observational') || a.includes('descriptive') || a.includes('exploratory')) {
    return true;
  }
  return t.includes('qualitative') && !a.includes('experimental');
}

function resolveExactColumn(candidate: string, allowedCols: string[]): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  const exact = allowedCols.find((c) => c === trimmed);
  if (exact) return exact;
  const ci = allowedCols.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  return ci || null;
}

export function chooseTestForVariablePair(
  rows: Record<string, string | number | null>[],
  dataSummary: DataOutput,
  iv: string,
  dv: string,
  intent: InferredVariableRoles['intent']
): StatisticalTestType {
  const isIvNum = dataSummary.numericColumns.includes(iv);
  const isDvNum = dataSummary.numericColumns.includes(dv);
  const isIvCat = dataSummary.categoricalColumns.includes(iv);
  const isDvCat = dataSummary.categoricalColumns.includes(dv);

  if (isIvCat && isDvNum) {
    const uniq = new Set(rows.map((r) => String(r[iv] ?? '').trim()).filter(Boolean)).size;
    return uniq === 2 ? 'Independent T-test' : 'ANOVA';
  }
  if (isIvNum && isDvCat) {
    const uniq = new Set(rows.map((r) => String(r[dv] ?? '').trim()).filter(Boolean)).size;
    return uniq === 2 ? 'Independent T-test' : 'ANOVA';
  }
  if (isIvCat && isDvCat) {
    return 'Chi-square Test';
  }
  if (intent === 'prediction') return 'Linear Regression';
  return 'Pearson Correlation';
}

export function validateAndAlignHypotheses(
  rawHypotheses: HypothesisItem[],
  rows: Record<string, string | number | null>[],
  dataSummary: DataOutput,
  researchContext: ResearchContextInput
): { hypotheses: HypothesisItem[]; alignmentNotes: string[] } {
  const notes: string[] = [];
  if (dataSummary.hasDataset === false || dataSummary.sourceType === 'none' || rows.length === 0) {
    return {
      hypotheses: rawHypotheses.map((h, i) => ({
        ...h,
        id: h.id || `H${i + 1}`,
        testable: false,
        untestableReason: 'No empirical dataset uploaded; statistical testing requires an uploaded CSV, TSV, XLSX, or XLS dataset.',
      })),
      alignmentNotes: ['No empirical dataset uploaded; hypotheses are retained as conceptual statements only.'],
    };
  }

  const excludedIds = new Set(dataSummary.excludedIdentifierColumns || []);
  const constants = new Set(dataSummary.constantColumns || []);
  const eligibleCols = [...dataSummary.numericColumns, ...dataSummary.categoricalColumns].filter(
    (c) => !excludedIds.has(c) && !constants.has(c)
  );
  const inferred = inferVariablesFromQuestion(
    researchContext,
    dataSummary.numericColumns.filter((c) => !constants.has(c)),
    dataSummary.categoricalColumns.filter((c) => !constants.has(c)),
    dataSummary.excludedIdentifierColumns || []
  );

  const aligned: HypothesisItem[] = [];
  const validTests = new Set<StatisticalTestType>([
    'Independent T-test',
    'Paired T-test',
    'Chi-square Test',
    'ANOVA',
    'Pearson Correlation',
    'Spearman Correlation',
    'Linear Regression',
  ]);

  for (let i = 0; i < rawHypotheses.length; i++) {
    const h = rawHypotheses[i];
    const id = h.id || `H${i + 1}`;
    const resolvedIv = resolveExactColumn(h.independentVariable || '', eligibleCols);
    const resolvedDv = resolveExactColumn(h.dependentVariable || '', eligibleCols);
    const rawIvWasId = excludedIds.has((h.independentVariable || '').trim());
    const rawDvWasId = excludedIds.has((h.dependentVariable || '').trim());
    const testType: StatisticalTestType = validTests.has(h.recommendedTest)
      ? h.recommendedTest
      : resolvedIv && resolvedDv
        ? chooseTestForVariablePair(rows, dataSummary, resolvedIv, resolvedDv, inferred.intent)
        : 'Pearson Correlation';

    if (rawIvWasId || rawDvWasId) {
      notes.push(`${id} referenced identifier column (${rawIvWasId ? h.independentVariable : h.dependentVariable}) and was flagged for exclusion.`);
      aligned.push({
        ...h,
        id,
        recommendedTest: testType,
        testable: false,
        untestableReason: `Identifier/serial column "${rawIvWasId ? h.independentVariable : h.dependentVariable}" cannot be used as a statistical variable.`,
      });
      continue;
    }

    if (!resolvedIv || !resolvedDv || resolvedIv === resolvedDv) {
      notes.push(`${id} referenced missing, constant, or identical variable(s) ("${h.independentVariable}", "${h.dependentVariable}"). Marked untestable instead of silently substituting columns.`);
      aligned.push({
        ...h,
        id,
        recommendedTest: testType,
        testable: false,
        untestableReason: !resolvedIv || !resolvedDv
          ? `One or both variables ("${h.independentVariable}", "${h.dependentVariable}") do not match valid non-identifier, non-constant dataset columns.`
          : `Independent and dependent variables cannot be identical ("${resolvedIv}").`,
      });
      continue;
    }

    aligned.push({
      ...h,
      id,
      independentVariable: resolvedIv,
      dependentVariable: resolvedDv,
      recommendedTest: testType,
      testable: true,
    });
  }

  // If LLM produced no testable hypotheses at all, construct grounded ones strictly from inferred roles
  const hasTestable = aligned.some((h) => h.testable !== false);
  if (!hasTestable && inferred.independentVariable && inferred.dependentVariable) {
    const iv = inferred.independentVariable;
    const dv = inferred.dependentVariable;
    const bothNum = dataSummary.numericColumns.includes(iv) && dataSummary.numericColumns.includes(dv);
    if (bothNum) {
      aligned.unshift(
        {
          id: 'H1',
          title: `Linear Association Between ${iv} and ${dv}`,
          statement: `There is a statistically significant linear association between ${iv} and ${dv}.`,
          nullHypothesis: `H0: The population Pearson correlation ρ(${iv}, ${dv}) = 0.`,
          alternativeHypothesis: `H1: The population Pearson correlation ρ(${iv}, ${dv}) ≠ 0.`,
          independentVariable: iv,
          dependentVariable: dv,
          expectedRelationship: 'Statistically significant linear association (two-tailed)',
          recommendedTest: 'Pearson Correlation',
          reasoning: inferred.reasoning,
          testable: true,
        },
        {
          id: 'H2',
          title: `Linear Prediction of ${dv} from ${iv}`,
          statement: `${iv} accounts for statistically significant linear variance in ${dv}.`,
          nullHypothesis: `H0: OLS regression slope β = 0 (${iv} does not linearly predict ${dv}).`,
          alternativeHypothesis: `H1: OLS regression slope β ≠ 0 (${iv} linearly predicts ${dv}).`,
          independentVariable: iv,
          dependentVariable: dv,
          expectedRelationship: 'Non-zero OLS regression slope (same variable pair as H1; non-independent evidence)',
          recommendedTest: 'Linear Regression',
          reasoning: `Quantifies effect slope (β), intercept, standard error, 95% CI, and R² for ${dv} ~ ${iv}.`,
          testable: true,
        }
      );
      notes.push(`Generated grounded hypotheses directly from inferred variables: IV = "${iv}", DV = "${dv}".`);
    } else {
      const test = chooseTestForVariablePair(rows, dataSummary, iv, dv, inferred.intent);
      aligned.unshift({
        id: 'H1',
        title: `Empirical Test: ${iv} and ${dv}`,
        statement: `${dv} varies significantly with ${iv}.`,
        nullHypothesis: `H0: No statistically significant relationship/difference exists between ${iv} and ${dv}.`,
        alternativeHypothesis: `H1: A statistically significant relationship/difference exists between ${iv} and ${dv}.`,
        independentVariable: iv,
        dependentVariable: dv,
        expectedRelationship: 'Significant group difference or association',
        recommendedTest: test,
        reasoning: inferred.reasoning,
        testable: true,
      });
      notes.push(`Generated grounded hypothesis using ${test}: IV = "${iv}", DV = "${dv}".`);
    }
  }

  return { hypotheses: aligned, alignmentNotes: notes };
}

// --- Agent 3: Non-destructive Cleaning & EDA Engine ---

export function analyzeDataset(
  dataset: DatasetStore,
  researchContext?: ResearchContextInput
): { output: DataOutput; cleanedDataset: DatasetStore } {
  if (dataset.sourceType === 'none' || dataset.columns.length === 0 || dataset.cleanedRows.length === 0) {
    return {
      output: createNoDatasetOutput(researchContext),
      cleanedDataset: dataset,
    };
  }

  const rawRows = dataset.cleanedRows;
  const cols = dataset.columns;
  const originalRowCount = rawRows.length;

  // Deduplicate cleanly without mutating original rawPreview
  const seen = new Set<string>();
  const deduped: Record<string, string | number | null>[] = [];
  let duplicateCount = 0;
  for (const row of rawRows) {
    const key = cols.map((c) => String(row[c] ?? '')).join('||');
    if (seen.has(key)) {
      duplicateCount++;
    } else {
      seen.add(key);
      deduped.push({ ...row });
    }
  }

  let totalMissingBefore = 0;
  const numericColumns: string[] = [];
  const categoricalColumns: string[] = [];
  const excludedIdentifierColumns: string[] = [];
  const constantColumns: string[] = [];
  const invalidNumericNotes: string[] = [];
  const columnTypes: Record<string, 'numeric' | 'categorical'> = {};
  const isExcludedIdMap: Record<string, boolean> = {};

  for (const col of cols) {
    let validNum = 0;
    let invalidTokens = 0;
    const sampleInvalid: string[] = [];
    const nonEmptyValues: (string | number)[] = [];

    for (const r of deduped) {
      const val = r[col];
      if (val === null || val === undefined || String(val).trim() === '') {
        totalMissingBefore++;
      } else {
        const cleanedVal = typeof val === 'number' ? val : String(val).trim();
        nonEmptyValues.push(cleanedVal);
        if (toNumber(val) !== null) {
          validNum++;
        } else {
          invalidTokens++;
          if (sampleInvalid.length < 3) sampleInvalid.push(String(cleanedVal));
        }
      }
    }

    const nonEmpty = nonEmptyValues.length;
    const idCheck = detectIdentifierColumn(col, nonEmptyValues);
    if (idCheck.isId) {
      excludedIdentifierColumns.push(col);
      isExcludedIdMap[col] = true;
      columnTypes[col] = 'categorical';
      continue;
    }

    const uniqNonEmpty = new Set(nonEmptyValues.map((v) => String(v))).size;
    if (uniqNonEmpty <= 1) {
      constantColumns.push(col);
    }

    if (nonEmpty > 0 && validNum / nonEmpty >= 0.8) {
      numericColumns.push(col);
      columnTypes[col] = 'numeric';
      if (invalidTokens > 0) {
        invalidNumericNotes.push(
          `Column "${col}" had ${invalidTokens} invalid non-numeric value(s) (e.g., ${sampleInvalid.map((s) => `"${s}"`).join(', ')}) treated as missing on the working copy.`
        );
      }
    } else {
      categoricalColumns.push(col);
      columnTypes[col] = 'categorical';
      if (nonEmpty > 0 && validNum / nonEmpty >= 0.5) {
        invalidNumericNotes.push(
          `Column "${col}" is ${Math.round((validNum / nonEmpty) * 100)}% numeric but contains ${invalidTokens} non-numeric entries (e.g., ${sampleInvalid.map((s) => `"${s}"`).join(', ')}). Classified as categorical pending data cleanup.`
        );
      }
    }
  }

  // Impute missing values cleanly (median for numeric, mode for categorical) on a copy
  // Identifier columns are preserved verbatim without imputation distortion.
  const cleaningSummary: string[] = [];
  if (duplicateCount > 0) {
    cleaningSummary.push(`Removed ${duplicateCount} exact duplicate record(s) from the working copy (original file untouched).`);
  } else {
    cleaningSummary.push('Verified 0 duplicate records in the dataset.');
  }
  if (excludedIdentifierColumns.length > 0) {
    cleaningSummary.push(`Excluded identifier/serial column(s) from statistical modeling and correlation matrix: ${excludedIdentifierColumns.join(', ')}.`);
  }
  if (constantColumns.length > 0) {
    cleaningSummary.push(`Flagged constant/zero-variance column(s): ${constantColumns.join(', ')}.`);
  }

  let imputedCount = 0;
  for (const col of cols) {
    if (isExcludedIdMap[col]) continue;
    if (columnTypes[col] === 'numeric') {
      const vals = deduped.map((r) => toNumber(r[col])).filter((v): v is number => v !== null).sort((a, b) => a - b);
      if (vals.length === 0) continue;
      const med = quantile(vals, 0.5);
      let colMissing = 0;
      for (const r of deduped) {
        const parsed = toNumber(r[col]);
        if (parsed === null) {
          r[col] = round(med, 3);
          colMissing++;
          imputedCount++;
        } else {
          r[col] = parsed;
        }
      }
      if (colMissing > 0) {
        cleaningSummary.push(`Imputed ${colMissing} missing/invalid value(s) in "${col}" using column median (${round(med, 3)}).`);
      }
    } else {
      const counts = new Map<string, number>();
      for (const r of deduped) {
        const s = String(r[col] ?? '').trim();
        if (s) counts.set(s, (counts.get(s) || 0) + 1);
      }
      const modeVal = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
      let colMissing = 0;
      for (const r of deduped) {
        const s = String(r[col] ?? '').trim();
        if (!s) {
          r[col] = modeVal;
          colMissing++;
          imputedCount++;
        } else {
          r[col] = s;
        }
      }
      if (colMissing > 0) {
        cleaningSummary.push(`Filled ${colMissing} missing value(s) in "${col}" with modal category ("${modeVal}").`);
      }
    }
  }
  if (imputedCount === 0) {
    cleaningSummary.push('No missing values required imputation across analytical columns.');
  }

  // Column stats on cleaned working copy + original missing count tracking + IQR outliers
  const outlierSummary: OutlierSummaryItem[] = [];
  const columnStats: ColumnStats[] = cols.map((col) => {
    const origMissing = rawRows.filter((r) => r[col] === null || r[col] === undefined || String(r[col]).trim() === '').length;
    const uniqueSet = new Set(deduped.map((r) => String(r[col] ?? '')));
    if (columnTypes[col] === 'numeric' && !isExcludedIdMap[col]) {
      const nums = deduped.map((r) => toNumber(r[col])).filter((v): v is number => v !== null).sort((a, b) => a - b);
      const q1 = quantile(nums, 0.25);
      const q3 = quantile(nums, 0.75);
      const iqr = q3 - q1;
      if (nums.length >= 4 && iqr > 0) {
        const lowerFence = q1 - 1.5 * iqr;
        const upperFence = q3 + 1.5 * iqr;
        const outCount = nums.filter((v) => v < lowerFence || v > upperFence).length;
        if (outCount > 0) {
          outlierSummary.push({
            column: col,
            count: outCount,
            lowerFence: round(lowerFence, 3),
            upperFence: round(upperFence, 3),
          });
        }
      }
      return {
        name: col,
        type: 'numeric',
        missingCount: origMissing,
        missingPct: originalRowCount ? round((origMissing / originalRowCount) * 100, 1) : 0,
        uniqueCount: uniqueSet.size,
        mean: round(mean(nums), 3),
        median: round(quantile(nums, 0.5), 3),
        stdDev: round(stdDev(nums), 3),
        min: nums.length ? round(nums[0], 3) : 0,
        max: nums.length ? round(nums[nums.length - 1], 3) : 0,
        q1: round(q1, 3),
        q3: round(q3, 3),
      };
    }
    const freq = new Map<string, number>();
    for (const r of deduped) {
      const s = String(r[col] ?? '');
      freq.set(s, (freq.get(s) || 0) + 1);
    }
    return {
      name: col,
      type: 'categorical',
      missingCount: origMissing,
      missingPct: originalRowCount ? round((origMissing / originalRowCount) * 100, 1) : 0,
      uniqueCount: uniqueSet.size,
      topValues: [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count })),
    };
  });

  // Correlation matrix ONLY when >= 2 non-ID, non-constant numeric columns exist.
  // Stored as array of row objects (Firestore does not support nested arrays).
  const corrCols = numericColumns.filter((c) => !constantColumns.includes(c)).slice(0, 8);
  const corrRows = corrCols.length >= 2
    ? corrCols.map((c1) => {
        const a = deduped.map((r) => toNumber(r[c1]) ?? 0);
        return {
          column: c1,
          values: corrCols.map((c2) => {
            if (c1 === c2) return 1;
            const b = deduped.map((r) => toNumber(r[c2]) ?? 0);
            return round(pearsonR(a, b), 3);
          }),
        };
      })
    : [];

  const nonIdMissingAfter = cols
    .filter((c) => !isExcludedIdMap[c])
    .reduce(
      (acc, c) =>
        acc + deduped.filter((r) => r[c] === null || r[c] === undefined || String(r[c]).trim() === '').length,
      0
    );

  // Dataset-to-research-question suitability evaluation
  const usableNum = numericColumns.filter((c) => !constantColumns.includes(c));
  const usableCat = categoricalColumns.filter((c) => !constantColumns.includes(c));
  let suitabilityAssessment = `Suitable for quantitative analysis with ${deduped.length} record(s), ${usableNum.length} non-constant numeric variable(s), and ${usableCat.length} categorical variable(s)`;
  if (excludedIdentifierColumns.length > 0) {
    suitabilityAssessment += ` (${excludedIdentifierColumns.length} identifier column(s) excluded: ${excludedIdentifierColumns.join(', ')})`;
  }
  if (researchContext?.researchQuestion) {
    const inferred = inferVariablesFromQuestion(researchContext, usableNum, usableCat, excludedIdentifierColumns);
    if (inferred.independentVariable && inferred.dependentVariable) {
      suitabilityAssessment += `. Primary question mapping: "${inferred.independentVariable}" (IV) → "${inferred.dependentVariable}" (DV) [${inferred.confidence} confidence].`;
    } else {
      suitabilityAssessment += '. Warning: fewer than 2 non-identifier variables are available to test the research question.';
    }
  } else {
    suitabilityAssessment += '.';
  }

  const dataQualityNotes: string[] = [];
  if (dataset.isSampleGenerated) {
    dataQualityNotes.push('No external CSV/TSV/Excel file was provided, so a reproducible synthetic sample dataset was generated for demonstration.');
  } else {
    dataQualityNotes.push(`Original uploaded file "${dataset.fileName}" was preserved untouched; cleaning and statistical tests run strictly on an isolated working copy.`);
  }
  if (excludedIdentifierColumns.length > 0) {
    dataQualityNotes.push(`Identifier/serial column(s) (${excludedIdentifierColumns.join(', ')}) were excluded from descriptive correlations, hypothesis generation, and inferential testing.`);
  }
  if (invalidNumericNotes.length > 0) {
    dataQualityNotes.push(...invalidNumericNotes);
  }
  if (outlierSummary.length > 0) {
    dataQualityNotes.push(
      `IQR outlier check detected potential outliers in: ${outlierSummary.map((o) => `${o.column} (${o.count})`).join(', ')}. Inspect before assuming parametric normality.`
    );
  }
  if (deduped.length < 30) {
    dataQualityNotes.push(`Small sample size (n = ${deduped.length}): parametric normality assumptions should be treated cautiously.`);
  }
  if (totalMissingBefore > originalRowCount * 0.1) {
    dataQualityNotes.push('Missingness exceeded 10% of total cells; consider sensitivity analysis.');
  }

  return {
    output: {
      overview: `Processed ${deduped.length} valid records across ${cols.length} total columns (${usableNum.length} analytical numeric, ${usableCat.length} analytical categorical, ${excludedIdentifierColumns.length} identifier excluded) from "${dataset.fileName}".`,
      fileName: dataset.fileName,
      sourceType: dataset.sourceType,
      hasDataset: true,
      rowCount: deduped.length,
      originalRowCount,
      duplicateCount,
      totalMissingBefore,
      totalMissingAfter: nonIdMissingAfter,
      cleaningSummary,
      columnStats,
      correlationMatrix: { columns: corrCols.length >= 2 ? corrCols : [], rows: corrRows },
      numericColumns,
      categoricalColumns,
      excludedIdentifierColumns,
      constantColumns,
      invalidNumericNotes,
      outlierSummary,
      suitabilityAssessment,
      previewRows: deduped.slice(0, 12),
      dataQualityNotes,
    },
    cleanedDataset: {
      ...dataset,
      rowCount: deduped.length,
      cleanedRows: deduped,
    },
  };
}

// --- Agent 5: Strict Exact Statistical Experimentation Engine (zero silent substitution) ---

function makeUnsuitableResult(
  hypothesis: HypothesisItem,
  testType: StatisticalTestType,
  x: string,
  y: string | undefined,
  sampleSize: number,
  reason: string,
  alternativeSuggested?: StatisticalTestType,
  exactVariableMatch = false
): ExperimentResultItem {
  return {
    id: `exp-${hypothesis.id}`,
    hypothesisId: hypothesis.id,
    testType,
    variablesUsed: { x, y },
    sampleSize,
    statisticName: 'N/A',
    testStatistic: 0,
    pValue: 1,
    alpha: 0.05,
    isSignificant: false,
    decision: 'Test Unsuitable',
    assumptionChecks: [reason],
    unsuitableReason: reason,
    alternativeSuggested,
    details: {},
    chartData: [],
    chartType: 'bar',
    interpretation: `${testType} could not be executed for "${x}"${y ? ` vs "${y}"` : ''}: ${reason}${alternativeSuggested ? ` Suggested alternative: ${alternativeSuggested}.` : ''}`,
    exactVariableMatch,
  };
}

export function runStatisticalTest(
  rows: Record<string, string | number | null>[],
  dataSummary: DataOutput,
  hypothesis: HypothesisItem,
  requestedTest?: StatisticalTestType,
  overrideVars?: { x?: string; y?: string; groupCol?: string }
): ExperimentResultItem {
  const testType = requestedTest || hypothesis.recommendedTest;
  const alpha = 0.05;
  const excludedIds = new Set(dataSummary.excludedIdentifierColumns || []);
  const constants = new Set(dataSummary.constantColumns || []);
  const numCols = dataSummary.numericColumns;
  const catCols = dataSummary.categoricalColumns.filter((c) => !excludedIds.has(c) && !isIdentifierColumnName(c));

  const rawX = overrideVars?.groupCol || overrideVars?.x || hypothesis.independentVariable || '';
  const rawY = overrideVars?.y || hypothesis.dependentVariable || '';

  if (dataSummary.hasDataset === false || dataSummary.sourceType === 'none' || rows.length === 0) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      rawX || 'Not available',
      rawY || 'Not available',
      0,
      'No empirical dataset uploaded; statistical tests cannot be computed.'
    );
  }

  if (hypothesis.testable === false && !overrideVars?.x && !overrideVars?.y) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      rawX,
      rawY,
      rows.length,
      hypothesis.untestableReason || 'Hypothesis was marked untestable against the uploaded dataset.'
    );
  }

  // Exact column lookup only (never silently substitute an unrelated column!)
  const allKnownCols = [...numCols, ...catCols];
  const xColExact = resolveExactColumn(rawX, allKnownCols);
  const yColExact = resolveExactColumn(rawY, allKnownCols);

  if (excludedIds.has(rawX.trim()) || excludedIds.has(rawY.trim())) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      rawX,
      rawY,
      rows.length,
      `Identifier/serial column ("${excludedIds.has(rawX.trim()) ? rawX : rawY}") cannot be used in statistical hypothesis testing.`
    );
  }

  if (!xColExact || !yColExact) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      rawX,
      rawY,
      rows.length,
      `Required variable(s) not found in dataset (${!xColExact ? `missing "${rawX}"` : ''}${!xColExact && !yColExact ? ', ' : ''}${!yColExact ? `missing "${rawY}"` : ''}). Silent variable substitution is disabled.`
    );
  }

  if (xColExact === yColExact) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      xColExact,
      yColExact,
      rows.length,
      `Independent variable and dependent variable must be distinct (both resolved to "${xColExact}").`
    );
  }

  if (constants.has(xColExact) || constants.has(yColExact)) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      xColExact,
      yColExact,
      rows.length,
      `Variable "${constants.has(xColExact) ? xColExact : yColExact}" is constant (zero variance) and cannot be tested inferentially.`,
      undefined,
      true
    );
  }

  if (rows.length < 4) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      xColExact,
      yColExact,
      rows.length,
      `Dataset requires at least 4 valid rows for inferential testing (found ${rows.length}).`,
      undefined,
      true
    );
  }

  const isXNum = numCols.includes(xColExact);
  const isYNum = numCols.includes(yColExact);
  const isXCat = catCols.includes(xColExact);
  const isYCat = catCols.includes(yColExact);
  const pairKey = [xColExact, yColExact].sort((a, b) => a.localeCompare(b)).join('||');
  const exactMatch =
    xColExact.toLowerCase() === (overrideVars?.groupCol || overrideVars?.x || hypothesis.independentVariable || '').trim().toLowerCase() &&
    yColExact.toLowerCase() === (overrideVars?.y || hypothesis.dependentVariable || '').trim().toLowerCase();

  // 1. Independent T-test (Welch's two-sample t-test)
  if (testType === 'Independent T-test') {
    const gCol = isXCat ? xColExact : null;
    const yCol = isYNum ? yColExact : null;
    if (!gCol || !yCol) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `Independent T-test requires a categorical grouping variable (X) and a numeric outcome (Y). Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
        isXNum && isYNum ? 'Pearson Correlation' : isXCat && isYCat ? 'Chi-square Test' : 'Independent T-test',
        exactMatch
      );
    }
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const g = String(r[gCol] ?? '').trim();
      const val = toNumber(r[yCol]);
      if (g && val !== null) {
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(val);
      }
    }
    const validEntries = [...groups.entries()].filter(([, arr]) => arr.length >= 2);
    if (validEntries.length < 2) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        gCol,
        yCol,
        rows.length,
        `Welch's t-test requires at least 2 groups with >= 2 valid observations each in "${gCol}".`,
        undefined,
        exactMatch
      );
    }
    if (validEntries.length > 2) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        gCol,
        yCol,
        rows.length,
        `Grouping column "${gCol}" has ${validEntries.length} levels (> 2). Use One-Way ANOVA instead of an Independent T-test.`,
        'ANOVA',
        exactMatch
      );
    }
    const [[g1Name, g1], [g2Name, g2]] = validEntries;
    const m1 = mean(g1);
    const m2 = mean(g2);
    const v1 = variance(g1);
    const v2 = variance(g2);
    if (v1 === 0 && v2 === 0 && m1 === m2) {
      return makeUnsuitableResult(hypothesis, testType, gCol, yCol, g1.length + g2.length, 'Both groups have zero variance and identical means.', undefined, exactMatch);
    }
    const se = Math.sqrt(v1 / g1.length + v2 / g2.length) || 1e-9;
    const tStat = (m1 - m2) / se;
    const dfNum = (v1 / g1.length + v2 / g2.length) ** 2;
    const dfDen = (v1 / g1.length) ** 2 / (g1.length - 1) + (v2 / g2.length) ** 2 / (g2.length - 1) || 1;
    const df = dfNum / dfDen;
    const pVal = studentTTwoTailedP(Math.abs(tStat), df);
    const tCrit = tCriticalApprox(df);
    const pooledSd = Math.sqrt(((g1.length - 1) * v1 + (g2.length - 1) * v2) / Math.max(1, g1.length + g2.length - 2)) || 1;
    const cohensD = (m1 - m2) / pooledSd;
    const sig = pVal < alpha;

    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: gCol, y: yCol, groupCol: gCol },
      sampleSize: g1.length + g2.length,
      statisticName: "Welch's t",
      testStatistic: round(tStat, 4),
      pValue: round(pVal, 6),
      degreesOfFreedom: round(df, 2),
      confidenceInterval: { low: round(m1 - m2 - tCrit * se, 3), high: round(m1 - m2 + tCrit * se, 3), level: '95%' },
      effectSize: { name: "Cohen's d", value: round(cohensD, 3) },
      alpha,
      isSignificant: sig,
      decision: sig ? 'Reject H0' : 'Fail to Reject H0',
      assumptionChecks: [
        `Used Welch's unequal-variance correction (df = ${round(df, 1)}).`,
        `Compared "${g1Name}" (n=${g1.length}) vs "${g2Name}" (n=${g2.length}) on "${yCol}".`,
        g1.length >= 30 && g2.length >= 30 ? 'Central Limit Theorem supports approximate normality (both n >= 30).' : 'Small group size noted; inspect distribution skew cautiously.',
      ],
      details: {
        [`Mean (${g1Name})`]: round(m1, 3),
        [`SD (${g1Name})`]: round(Math.sqrt(v1), 3),
        [`Mean (${g2Name})`]: round(m2, 3),
        [`SD (${g2Name})`]: round(Math.sqrt(v2), 3),
        'Mean Difference': round(m1 - m2, 3),
      },
      chartData: [
        { label: g1Name, value: round(m1, 3), secondary: round(Math.sqrt(v1), 3) },
        { label: g2Name, value: round(m2, 3), secondary: round(Math.sqrt(v2), 3) },
      ],
      chartType: 'bar',
      interpretation: sig
        ? `A statistically significant difference was observed in "${yCol}" between "${g1Name}" (M = ${round(m1, 2)}) and "${g2Name}" (M = ${round(m2, 2)}), t(${round(df, 1)}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}, Cohen's d = ${round(cohensD, 2)}. Reject H0 at α = 0.05.`
        : `No statistically significant difference was detected in "${yCol}" between "${g1Name}" (M = ${round(m1, 2)}) and "${g2Name}" (M = ${round(m2, 2)}), t(${round(df, 1)}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}. Fail to reject H0.`,
      evidencePairKey: pairKey,
      exactVariableMatch: exactMatch,
    };
  }

  // 2. Paired T-test
  if (testType === 'Paired T-test') {
    if (!isXNum || !isYNum) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `Paired T-test requires two numeric paired measurement columns. Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
        isXCat && isYNum ? 'Independent T-test' : 'Chi-square Test',
        exactMatch
      );
    }
    const diffs: number[] = [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of rows) {
      const a = toNumber(r[xColExact]);
      const b = toNumber(r[yColExact]);
      if (a !== null && b !== null) {
        xs.push(a);
        ys.push(b);
        diffs.push(b - a);
      }
    }
    if (diffs.length < 3) {
      return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, diffs.length, 'Paired T-test requires at least 3 matched numeric pairs.', undefined, exactMatch);
    }
    const n = diffs.length;
    const md = mean(diffs);
    const sd = stdDev(diffs);
    if (sd === 0) {
      return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, n, 'All paired differences are identical (SD = 0).', undefined, exactMatch);
    }
    const se = sd / Math.sqrt(n);
    const tStat = md / se;
    const df = n - 1;
    const pVal = studentTTwoTailedP(Math.abs(tStat), df);
    const tCrit = tCriticalApprox(df);
    const sig = pVal < alpha;

    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: xColExact, y: yColExact },
      sampleSize: n,
      statisticName: 'Paired t',
      testStatistic: round(tStat, 4),
      pValue: round(pVal, 6),
      degreesOfFreedom: df,
      confidenceInterval: { low: round(md - tCrit * se, 3), high: round(md + tCrit * se, 3), level: '95%' },
      effectSize: { name: "Cohen's dz", value: round(md / sd, 3) },
      alpha,
      isSignificant: sig,
      decision: sig ? 'Reject H0' : 'Fail to Reject H0',
      assumptionChecks: [
        `Evaluated ${n} matched observation pairs (${yColExact} - ${xColExact}).`,
        n >= 30 ? 'Sample size satisfies CLT for mean difference normality.' : 'Inspect difference distribution for outliers.',
      ],
      details: {
        [`Mean (${xColExact})`]: round(mean(xs), 3),
        [`Mean (${yColExact})`]: round(mean(ys), 3),
        'Mean Difference': round(md, 3),
        'SD of Difference': round(sd, 3),
      },
      chartData: [
        { label: xColExact, value: round(mean(xs), 3) },
        { label: yColExact, value: round(mean(ys), 3) },
      ],
      chartType: 'bar',
      interpretation: sig
        ? `Paired measurements shifted significantly from "${xColExact}" (M = ${round(mean(xs), 2)}) to "${yColExact}" (M = ${round(mean(ys), 2)}), Δ = ${round(md, 2)}, t(${df}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}. Reject H0.`
        : `No statistically significant paired change was found between "${xColExact}" and "${yColExact}" (Δ = ${round(md, 2)}, t(${df}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}). Fail to reject H0.`,
      evidencePairKey: pairKey,
      exactVariableMatch: exactMatch,
    };
  }

  // 3. One-Way ANOVA (NO silent fallback to regression/correlation!)
  if (testType === 'ANOVA') {
    if (!isXCat || !isYNum) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `One-way ANOVA requires a categorical grouping variable (X) and a numeric outcome (Y). Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
        isXNum && isYNum ? 'Linear Regression' : isXCat && isYCat ? 'Chi-square Test' : undefined,
        exactMatch
      );
    }
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const g = String(r[xColExact] ?? '').trim();
      const v = toNumber(r[yColExact]);
      if (g && v !== null) {
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(v);
      }
    }
    const entries = [...groups.entries()].filter(([, arr]) => arr.length >= 2);
    if (entries.length < 2) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `One-way ANOVA requires at least 2 distinct groups in "${xColExact}" with >= 2 valid observations each.`,
        isXNum && isYNum ? 'Pearson Correlation' : undefined,
        exactMatch
      );
    }
    if (entries.length > 10) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `Grouping column "${xColExact}" has ${entries.length} distinct levels, which is too granular for standard one-way ANOVA.`,
        undefined,
        exactMatch
      );
    }
    const allVals = entries.flatMap(([, a]) => a);
    const grandMean = mean(allVals);
    const N = allVals.length;
    const k = entries.length;
    let ssb = 0;
    let ssw = 0;
    for (const [, arr] of entries) {
      const gm = mean(arr);
      ssb += arr.length * (gm - grandMean) ** 2;
      for (const v of arr) ssw += (v - gm) ** 2;
    }
    const df1 = k - 1;
    const df2 = N - k;
    const msb = ssb / df1;
    const msw = ssw / Math.max(1, df2) || 1e-9;
    const fStat = msb / msw;
    const pVal = fDistPValue(fStat, df1, df2);
    const etaSq = ssb / (ssb + ssw || 1);
    const sig = pVal < alpha;

    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: xColExact, y: yColExact, groupCol: xColExact },
      sampleSize: N,
      statisticName: 'F',
      testStatistic: round(fStat, 4),
      pValue: round(pVal, 6),
      degreesOfFreedom: `${df1}, ${df2}`,
      effectSize: { name: 'Eta-squared (η²)', value: round(etaSq, 3) },
      alpha,
      isSignificant: sig,
      decision: sig ? 'Reject H0' : 'Fail to Reject H0',
      assumptionChecks: [
        `Evaluated ${k} independent groups of "${xColExact}" on "${yColExact}" (total N = ${N}).`,
        'Assumes approximate homogeneity of variance across groups; verify post-hoc pairwise comparisons when significant.',
      ],
      details: {
        'Between-Group SS': round(ssb, 3),
        'Within-Group SS': round(ssw, 3),
        'Grand Mean': round(grandMean, 3),
        Groups: k,
      },
      chartData: entries.map(([name, arr]) => ({
        label: name,
        value: round(mean(arr), 3),
        secondary: round(stdDev(arr), 3),
      })),
      chartType: 'bar',
      interpretation: sig
        ? `One-way ANOVA indicates significant mean differences in "${yColExact}" across "${xColExact}" groups, F(${df1}, ${df2}) = ${round(fStat, 3)}, p = ${round(pVal, 5)}, η² = ${round(etaSq, 3)}. Reject H0.`
        : `One-way ANOVA found no significant difference in "${yColExact}" across "${xColExact}" groups, F(${df1}, ${df2}) = ${round(fStat, 3)}, p = ${round(pVal, 5)}. Fail to reject H0.`,
      evidencePairKey: pairKey,
      exactVariableMatch: exactMatch,
    };
  }

  // 4. Chi-square Test of Independence
  if (testType === 'Chi-square Test') {
    if (!isXCat || !isYCat) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `Chi-square Test requires two categorical variables. Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
        isXNum && isYNum ? 'Pearson Correlation' : 'ANOVA',
        exactMatch
      );
    }
    const vals1 = [...new Set(rows.map((r) => String(r[xColExact] ?? '').trim()).filter(Boolean))].slice(0, 8);
    const vals2 = [...new Set(rows.map((r) => String(r[yColExact] ?? '').trim()).filter(Boolean))].slice(0, 8);
    if (vals1.length < 2 || vals2.length < 2) {
      return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, rows.length, 'Chi-square Test requires at least 2 distinct categories in each variable.', undefined, exactMatch);
    }
    const table: number[][] = vals1.map(() => vals2.map(() => 0));
    let total = 0;
    for (const r of rows) {
      const i = vals1.indexOf(String(r[xColExact] ?? '').trim());
      const j = vals2.indexOf(String(r[yColExact] ?? '').trim());
      if (i >= 0 && j >= 0) {
        table[i][j]++;
        total++;
      }
    }
    const rowSums = table.map((row) => row.reduce((a, b) => a + b, 0));
    const colSums = vals2.map((_, j) => table.reduce((a, row) => a + row[j], 0));
    let chi2 = 0;
    let lowExpected = 0;
    for (let i = 0; i < vals1.length; i++) {
      for (let j = 0; j < vals2.length; j++) {
        const exp = (rowSums[i] * colSums[j]) / Math.max(1, total);
        if (exp < 5) lowExpected++;
        if (exp > 0) chi2 += (table[i][j] - exp) ** 2 / exp;
      }
    }
    const df = Math.max(1, (vals1.length - 1) * (vals2.length - 1));
    const pVal = chiSquarePValue(chi2, df);
    const minDim = Math.max(1, Math.min(vals1.length - 1, vals2.length - 1));
    const cramersV = Math.sqrt(chi2 / Math.max(1, total * minDim));
    const sig = pVal < alpha;

    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: xColExact, y: yColExact },
      sampleSize: total,
      statisticName: 'χ²',
      testStatistic: round(chi2, 4),
      pValue: round(pVal, 6),
      degreesOfFreedom: df,
      effectSize: { name: "Cramér's V", value: round(cramersV, 3) },
      alpha,
      isSignificant: sig,
      decision: sig ? 'Reject H0' : 'Fail to Reject H0',
      assumptionChecks: [
        `Contingency matrix: ${vals1.length} × ${vals2.length} (N = ${total}).`,
        lowExpected > 0 ? `${lowExpected} cell(s) had expected count < 5; consider Fisher's exact test.` : 'All cells satisfy minimum expected frequency >= 5.',
      ],
      details: {
        'Chi-Square (χ²)': round(chi2, 3),
        'Degrees of Freedom': df,
        'Low Expected Cells': lowExpected,
      },
      chartData: vals1.map((label, idx) => ({
        label,
        value: table[idx][0] || 0,
        secondary: table[idx][1] || 0,
      })),
      chartType: 'bar',
      interpretation: sig
        ? `A statistically significant association exists between "${xColExact}" and "${yColExact}", χ²(${df}) = ${round(chi2, 3)}, p = ${round(pVal, 5)}, Cramér's V = ${round(cramersV, 3)}. Reject H0.`
        : `No statistically significant independence deviation between "${xColExact}" and "${yColExact}", χ²(${df}) = ${round(chi2, 3)}, p = ${round(pVal, 5)}. Fail to reject H0.`,
      evidencePairKey: pairKey,
      exactVariableMatch: exactMatch,
    };
  }

  // 5. Linear Regression (OLS)
  if (testType === 'Linear Regression') {
    if (!isXNum || !isYNum) {
      return makeUnsuitableResult(
        hypothesis,
        testType,
        xColExact,
        yColExact,
        rows.length,
        `Simple Linear Regression requires two numeric variables. Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
        isXCat && isYNum ? 'ANOVA' : 'Chi-square Test',
        exactMatch
      );
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of rows) {
      const a = toNumber(r[xColExact]);
      const b = toNumber(r[yColExact]);
      if (a !== null && b !== null) {
        xs.push(a);
        ys.push(b);
      }
    }
    const n = xs.length;
    if (n < 3) {
      return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, n, 'Linear Regression requires at least 3 paired numeric observations.', undefined, exactMatch);
    }
    const mx = mean(xs);
    const my = mean(ys);
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i] - mx) ** 2;
      sxy += (xs[i] - mx) * (ys[i] - my);
    }
    if (sxx === 0) {
      return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, n, `Predictor "${xColExact}" has zero variance.`, undefined, exactMatch);
    }
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    let sse = 0;
    let sst = 0;
    for (let i = 0; i < n; i++) {
      const pred = intercept + slope * xs[i];
      sse += (ys[i] - pred) ** 2;
      sst += (ys[i] - my) ** 2;
    }
    const r2 = sst === 0 ? 0 : Math.max(0, Math.min(1, 1 - sse / sst));
    const df = Math.max(1, n - 2);
    const mse = sse / df;
    const seSlope = Math.sqrt(mse / sxx);
    const tStat = seSlope === 0 ? 0 : slope / seSlope;
    const pVal = studentTTwoTailedP(Math.abs(tStat), df);
    const tCrit = tCriticalApprox(df);
    const sig = pVal < alpha;

    const samplePts = xs.slice(0, 60).map((xv, i) => ({
      label: String(round(xv, 2)),
      value: round(ys[i], 3),
      secondary: round(intercept + slope * xv, 3),
    }));

    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: xColExact, y: yColExact },
      sampleSize: n,
      statisticName: 't (slope)',
      testStatistic: round(tStat, 4),
      pValue: round(pVal, 6),
      degreesOfFreedom: df,
      confidenceInterval: { low: round(slope - tCrit * seSlope, 4), high: round(slope + tCrit * seSlope, 4), level: '95%' },
      effectSize: { name: 'R²', value: round(r2, 4) },
      alpha,
      isSignificant: sig,
      decision: sig ? 'Reject H0' : 'Fail to Reject H0',
      assumptionChecks: [
        `Fitted OLS model: ${yColExact} = ${round(intercept, 4)} + ${round(slope, 4)} × ${xColExact}.`,
        `Explained variance R² = ${round(r2 * 100, 2)}% across n = ${n} paired observations.`,
        'Simple OLS slope test is mathematically equivalent to Pearson correlation on the same pair (do not count as independent evidence); observational slope does not prove causation.',
      ],
      details: {
        Slope: round(slope, 4),
        Intercept: round(intercept, 4),
        'Standard Error': round(seSlope, 4),
        'R-squared': round(r2, 4),
      },
      chartData: samplePts.sort((a, b) => Number(a.label) - Number(b.label)),
      chartType: 'scatter',
      interpretation: sig
        ? `OLS linear regression shows "${xColExact}" is a statistically significant linear predictor of "${yColExact}" (Slope = ${round(slope, 4)}, Intercept = ${round(intercept, 4)}, R² = ${round(r2, 4)}, t(${df}) = ${round(tStat, 4)}, p = ${round(pVal, 4)}). Reject H0 at α = 0.05.`
        : `OLS linear regression found no statistically significant linear relationship predicting "${yColExact}" from "${xColExact}" (Slope = ${round(slope, 4)}, Intercept = ${round(intercept, 4)}, R² = ${round(r2, 4)}, t(${df}) = ${round(tStat, 4)}, p = ${round(pVal, 4)}). Fail to reject H0 at α = 0.05.`,
      evidencePairKey: pairKey,
      exactVariableMatch: exactMatch,
    };
  }

  // 6 & 7. Pearson or Spearman Correlation
  if (!isXNum || !isYNum) {
    return makeUnsuitableResult(
      hypothesis,
      testType,
      xColExact,
      yColExact,
      rows.length,
      `${testType} requires two numeric variables. Got "${xColExact}" (${isXNum ? 'numeric' : 'categorical'}) and "${yColExact}" (${isYNum ? 'numeric' : 'categorical'}).`,
      isXCat && isYCat ? 'Chi-square Test' : 'ANOVA',
      exactMatch
    );
  }
  const useSpearman = testType === 'Spearman Correlation';
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of rows) {
    const a = toNumber(r[xColExact]);
    const b = toNumber(r[yColExact]);
    if (a !== null && b !== null) {
      xs.push(a);
      ys.push(b);
    }
  }
  const n = xs.length;
  if (n < 3) {
    return makeUnsuitableResult(hypothesis, testType, xColExact, yColExact, n, `${testType} requires at least 3 paired numeric observations.`, undefined, exactMatch);
  }
  const rVal = useSpearman ? pearsonR(rankArray(xs), rankArray(ys)) : pearsonR(xs, ys);
  const df = Math.max(1, n - 2);
  const tStat = Math.abs(rVal) >= 1 ? 999 : rVal * Math.sqrt(df / Math.max(1e-12, 1 - rVal * rVal));
  const pVal = studentTTwoTailedP(Math.abs(tStat), df);
  const sig = pVal < alpha;

  // Fisher z 95% CI
  const z = 0.5 * Math.log((1 + Math.min(0.999, Math.max(-0.999, rVal))) / (1 - Math.min(0.999, Math.max(-0.999, rVal))));
  const seZ = n > 3 ? 1 / Math.sqrt(n - 3) : 0;
  const ciLow = Math.tanh(z - 1.96 * seZ);
  const ciHigh = Math.tanh(z + 1.96 * seZ);

  return {
    id: `exp-${hypothesis.id}`,
    hypothesisId: hypothesis.id,
    testType: useSpearman ? 'Spearman Correlation' : 'Pearson Correlation',
    variablesUsed: { x: xColExact, y: yColExact },
    sampleSize: n,
    statisticName: useSpearman ? 'ρ (rho)' : 'r',
    testStatistic: round(rVal, 4),
    pValue: round(pVal, 6),
    degreesOfFreedom: df,
    confidenceInterval: { low: round(ciLow, 3), high: round(ciHigh, 3), level: '95%' },
    effectSize: { name: 'r²', value: round(rVal * rVal, 4) },
    alpha,
    isSignificant: sig,
    decision: sig ? 'Reject H0' : 'Fail to Reject H0',
    assumptionChecks: [
      `Computed ${useSpearman ? 'Spearman rank-order' : 'Pearson product-moment'} correlation over n = ${n} pairs.`,
      useSpearman ? 'Non-parametric monotonic relationship test.' : 'Checks linear association; correlation does not imply causation.',
    ],
    details: {
      [useSpearman ? 'Spearman ρ' : 'Pearson r']: round(rVal, 4),
      't-approximation': round(tStat, 4),
      'Shared Variance (r²)': round(rVal * rVal, 4),
    },
    chartData: xs.slice(0, 60).map((xv, i) => ({
      label: String(round(xv, 2)),
      value: round(ys[i], 3),
    })),
    chartType: 'scatter',
    interpretation: sig
      ? `A statistically significant ${rVal >= 0 ? 'positive' : 'negative'} ${useSpearman ? 'monotonic' : 'linear'} correlation was measured between "${xColExact}" and "${yColExact}" (${useSpearman ? 'ρ' : 'r'} = ${round(rVal, 4)}, p = ${round(pVal, 4)}, 95% CI [${round(ciLow, 2)}, ${round(ciHigh, 2)}]). Reject H0 at α = 0.05.`
      : `No statistically significant correlation was detected between "${xColExact}" and "${yColExact}" (${useSpearman ? 'ρ' : 'r'} = ${round(rVal, 4)}, p = ${round(pVal, 4)}, 95% CI [${round(ciLow, 2)}, ${round(ciHigh, 2)}]). Fail to reject H0 at α = 0.05.`,
    evidencePairKey: pairKey,
    exactVariableMatch: exactMatch,
  };
}

// --- Multiple-Testing (Holm-Bonferroni) & Non-Independent Evidence Audit ---

export interface MultipleTestingAuditResult {
  experiments: ExperimentResultItem[];
  independentTestsCount: number;
  significantTestsCount: number;
  significantIndependentCount: number;
  pairedWarnings: string[];
  multipleTestingNote: string;
}

export function applyMultipleTestingAndPairingAudit(
  experiments: ExperimentResultItem[]
): MultipleTestingAuditResult {
  const cloned = experiments.map((e) => ({
    ...e,
    nonIndependentWith: undefined as string[] | undefined,
  }));

  const pairedWarnings: string[] = [];
  // Detect Pearson/Spearman + Simple Linear Regression on the same (X, Y) variable pair
  for (let i = 0; i < cloned.length; i++) {
    const a = cloned[i];
    if (a.decision === 'Test Unsuitable' || !a.evidencePairKey) continue;
    for (let j = i + 1; j < cloned.length; j++) {
      const b = cloned[j];
      if (b.decision === 'Test Unsuitable' || b.evidencePairKey !== a.evidencePairKey) continue;
      const isAcorrOrReg =
        a.testType === 'Pearson Correlation' ||
        a.testType === 'Spearman Correlation' ||
        a.testType === 'Linear Regression';
      const isBcorrOrReg =
        b.testType === 'Pearson Correlation' ||
        b.testType === 'Spearman Correlation' ||
        b.testType === 'Linear Regression';
      if (isAcorrOrReg && isBcorrOrReg) {
        a.nonIndependentWith = [...(a.nonIndependentWith || []), b.hypothesisId];
        b.nonIndependentWith = [...(b.nonIndependentWith || []), a.hypothesisId];
        pairedWarnings.push(
          `${a.hypothesisId} (${a.testType}) and ${b.hypothesisId} (${b.testType}) evaluate the exact same variable pair (${a.variablesUsed.x}, ${a.variablesUsed.y}); treat them as complementary views of the same evidence, not two independent confirmations.`
        );
      }
    }
  }

  // Group testable experiments into independent evidence families by evidencePairKey
  const familyMinP = new Map<string, number>();
  for (const e of cloned) {
    if (e.decision === 'Test Unsuitable') continue;
    const key = e.evidencePairKey || e.id;
    const prev = familyMinP.get(key);
    if (prev === undefined || e.pValue < prev) familyMinP.set(key, e.pValue);
  }

  // Holm-Bonferroni step-down procedure across independent families
  const familiesSorted = [...familyMinP.entries()].sort((a, b) => a[1] - b[1]);
  const m = familiesSorted.length;
  const familyAdjP = new Map<string, number>();
  let runningMax = 0;
  for (let i = 0; i < m; i++) {
    const [key, p] = familiesSorted[i];
    const adj = Math.min(1, p * (m - i));
    runningMax = Math.max(runningMax, adj);
    familyAdjP.set(key, round(runningMax, 6));
  }

  for (const e of cloned) {
    if (e.decision === 'Test Unsuitable') {
      e.adjustedDecisionHolm = 'Test Unsuitable';
      continue;
    }
    const key = e.evidencePairKey || e.id;
    const adjP = familyAdjP.get(key) ?? e.pValue;
    e.adjustedPValueHolm = adjP;
    e.adjustedDecisionHolm = adjP < e.alpha ? 'Reject H0' : 'Fail to Reject H0';
  }

  const testable = cloned.filter((e) => e.decision !== 'Test Unsuitable');
  const significantTestsCount = testable.filter((e) => e.isSignificant).length;
  const significantIndependentCount = [...familyMinP.entries()].filter(([, p]) => p < 0.05).length;

  let multipleTestingNote: string;
  if (m === 0) {
    multipleTestingNote = 'No valid inferential tests completed; multiple-testing adjustment not applicable.';
  } else if (m === 1) {
    multipleTestingNote =
      testable.length > 1
        ? `All ${testable.length} executed tests examine 1 independent variable pair (${significantIndependentCount}/1 significant at α = 0.05); Holm-Bonferroni adjustment leaves p unchanged (m = 1 independent family).`
        : `Single independent hypothesis test evaluated at α = 0.05 (m = 1).`;
  } else {
    const holmSigCount = [...familyAdjP.values()].filter((p) => p < 0.05).length;
    multipleTestingNote = `Applied Holm-Bonferroni adjustment across m = ${m} independent variable-pair families. Unadjusted significant families: ${significantIndependentCount}/${m}; Holm-adjusted significant families: ${holmSigCount}/${m}.`;
  }

  return {
    experiments: cloned,
    independentTestsCount: m,
    significantTestsCount,
    significantIndependentCount,
    pairedWarnings,
    multipleTestingNote,
  };
}

// --- Pre-Report Ground-Truth Consistency Validator ---

export function buildGroundedReportValidation(
  report: Omit<ReportOutput, 'validationReport'>,
  dataOut: DataOutput,
  experiments: ExperimentResultItem[],
  researchContext: ResearchContextInput
): ReportValidationSummary {
  const checks: { label: string; passed: boolean; detail: string }[] = [];
  const warnings: string[] = [];

  const fullText = [
    report.title,
    report.abstract,
    report.introduction,
    report.problemStatement,
    report.researchObjectives,
    report.literatureReview,
    report.researchGap,
    report.researchMethodology,
    report.datasetDescription,
    report.hypothesisSection,
    report.experimentalResults,
    report.discussion,
    report.criticEvaluation,
    report.conclusion,
    report.limitations,
  ].join('\n');

  // 1. No literal "undefined" or "NaN" leaked into prose
  const hasUndefined = /\bundefined\b/i.test(fullText) || /\bNaN\b/.test(fullText);
  checks.push({
    label: 'No undefined/NaN placeholders',
    passed: !hasUndefined,
    detail: hasUndefined ? 'Detected literal "undefined" or "NaN" in report text.' : 'Verified zero undefined/NaN tokens.',
  });

  // 2. Dataset filename & row count consistency
  if (dataOut.hasDataset !== false && dataOut.sourceType !== 'none' && dataOut.rowCount > 0) {
    const hasZeroClaim = /\b0\s+(?:dataset\s+)?(?:records|rows)\b/i.test(fullText);
    const mentionsFile = report.datasetDescription.includes(dataOut.fileName) || fullText.includes(dataOut.fileName);
    const mentionsRows = fullText.includes(String(dataOut.rowCount));
    checks.push({
      label: 'Dataset metadata consistency',
      passed: !hasZeroClaim && mentionsFile && mentionsRows,
      detail: !hasZeroClaim && mentionsFile && mentionsRows
        ? `Verified "${dataOut.fileName}" and n = ${dataOut.rowCount}.`
        : `Issue: ${hasZeroClaim ? 'falsely mentions 0 records; ' : ''}${!mentionsFile ? `missing filename "${dataOut.fileName}"; ` : ''}${!mentionsRows ? `missing row count ${dataOut.rowCount}.` : ''}`,
    });
  } else {
    const falselyClaimsEmpirical = /\bp\s*=\s*0\.\d+/i.test(report.experimentalResults);
    checks.push({
      label: 'No-dataset transparency',
      passed: !falselyClaimsEmpirical,
      detail: falselyClaimsEmpirical
        ? 'Warning: report mentions empirical p-values despite no uploaded dataset.'
        : 'Correctly states no dataset uploaded and no empirical stats executed.',
    });
  }

  // 3. p-value <-> H0 decision consistency
  let pDecisionOk = true;
  for (const e of experiments) {
    if (e.decision === 'Test Unsuitable') continue;
    const expectedSig = e.pValue < e.alpha;
    if (e.isSignificant !== expectedSig || e.decision !== (expectedSig ? 'Reject H0' : 'Fail to Reject H0')) {
      pDecisionOk = false;
      warnings.push(`${e.hypothesisId} (${e.testType}) has inconsistent p=${e.pValue} vs decision="${e.decision}".`);
    }
  }
  checks.push({
    label: 'p-value and decision alignment',
    passed: pDecisionOk,
    detail: pDecisionOk ? `All ${experiments.length} test decisions match α = 0.05.` : 'Mismatch found between p-value and H0 decision.',
  });

  // 4. Causal-language guardrail for observational/correlational studies
  if (isObservationalOrCorrelational(researchContext.researchApproach, researchContext.researchType)) {
    const conclusionLower = `${report.discussion}\n${report.conclusion}`.toLowerCase();
    const hasOverclaim =
      /\b(proves? that|causally determines?|directly causes?)\b/.test(conclusionLower) &&
      !/(does not prove|cannot prove|do not establish|not causal|cannot establish)/.test(conclusionLower);
    checks.push({
      label: 'Non-causal wording for observational study',
      passed: !hasOverclaim,
      detail: hasOverclaim
        ? 'Flagged causal language in an observational/correlational design.'
        : 'Avoids unsupported causal claims.',
    });
    if (hasOverclaim) {
      warnings.push('Correlational/observational study report should not claim direct causation.');
    }
  }

  const passed = checks.every((c) => c.passed);
  return { passed, checks, warnings };
}
