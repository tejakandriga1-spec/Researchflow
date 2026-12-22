import {
  ColumnStats,
  DataOutput,
  DatasetStore,
  ExperimentResultItem,
  HypothesisItem,
  StatisticalTestType,
} from '../types/research';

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

// --- Agent 3: Non-destructive Cleaning & EDA Engine ---

export function analyzeDataset(dataset: DatasetStore): { output: DataOutput; cleanedDataset: DatasetStore } {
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
  const columnTypes: Record<string, 'numeric' | 'categorical'> = {};

  for (const col of cols) {
    let validNum = 0;
    let nonEmpty = 0;
    for (const r of deduped) {
      const val = r[col];
      if (val === null || val === undefined || String(val).trim() === '') {
        totalMissingBefore++;
      } else {
        nonEmpty++;
        if (toNumber(val) !== null) validNum++;
      }
    }
    const isId = /(_id|^id$)/i.test(col);
    if (!isId && nonEmpty > 0 && validNum / nonEmpty >= 0.8) {
      numericColumns.push(col);
      columnTypes[col] = 'numeric';
    } else {
      categoricalColumns.push(col);
      columnTypes[col] = 'categorical';
    }
  }

  // Impute missing values cleanly (median for numeric, mode for categorical) on a copy
  const cleaningSummary: string[] = [];
  if (duplicateCount > 0) {
    cleaningSummary.push(`Removed ${duplicateCount} exact duplicate record(s) from the working copy (original file untouched).`);
  } else {
    cleaningSummary.push('Verified 0 duplicate records in the dataset.');
  }

  let imputedCount = 0;
  for (const col of cols) {
    if (columnTypes[col] === 'numeric') {
      const vals = deduped.map((r) => toNumber(r[col])).filter((v): v is number => v !== null).sort((a, b) => a - b);
      if (vals.length === 0) continue;
      const med = quantile(vals, 0.5);
      let colMissing = 0;
      for (const r of deduped) {
        if (toNumber(r[col]) === null) {
          r[col] = round(med, 3);
          colMissing++;
          imputedCount++;
        } else {
          r[col] = toNumber(r[col]);
        }
      }
      if (colMissing > 0) {
        cleaningSummary.push(`Imputed ${colMissing} missing value(s) in "${col}" using column median (${round(med, 3)}).`);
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
    cleaningSummary.push('No missing values required imputation across any column.');
  }

  // Column stats on cleaned working copy + original missing count tracking
  const columnStats: ColumnStats[] = cols.map((col) => {
    const origMissing = rawRows.filter((r) => r[col] === null || r[col] === undefined || String(r[col]).trim() === '').length;
    const uniqueSet = new Set(deduped.map((r) => String(r[col] ?? '')));
    if (columnTypes[col] === 'numeric') {
      const nums = deduped.map((r) => toNumber(r[col])).filter((v): v is number => v !== null).sort((a, b) => a - b);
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
        q1: round(quantile(nums, 0.25), 3),
        q3: round(quantile(nums, 0.75), 3),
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

  // Correlation matrix (Pearson across numeric cols, max 8)
  // Stored as array of row objects (Firestore does not support nested arrays).
  const corrCols = numericColumns.slice(0, 8);
  const corrRows = corrCols.map((c1) => {
    const a = deduped.map((r) => toNumber(r[c1]) ?? 0);
    return {
      column: c1,
      values: corrCols.map((c2) => {
        if (c1 === c2) return 1;
        const b = deduped.map((r) => toNumber(r[c2]) ?? 0);
        return round(pearsonR(a, b), 3);
      }),
    };
  });

  const dataQualityNotes: string[] = [];
  if (dataset.isSampleGenerated) {
    dataQualityNotes.push('No external CSV/Excel file was provided, so a reproducible synthetic sample dataset was generated for pipeline demonstration. Upload your own dataset to analyze real empirical records.');
  } else {
    dataQualityNotes.push(`Original uploaded file "${dataset.fileName}" was preserved untouched; cleaning and statistical tests run strictly on an isolated working copy.`);
  }
  if (deduped.length < 30) {
    dataQualityNotes.push(`Small sample size (n = ${deduped.length}): parametric normality assumptions should be treated cautiously.`);
  }
  if (totalMissingBefore > originalRowCount * 0.1) {
    dataQualityNotes.push('Missingness exceeded 10% of total cells; consider sensitivity analysis.');
  }

  return {
    output: {
      overview: `Processed ${deduped.length} valid records across ${cols.length} variables (${numericColumns.length} numeric, ${categoricalColumns.length} categorical).`,
      fileName: dataset.fileName,
      sourceType: dataset.sourceType,
      rowCount: deduped.length,
      originalRowCount,
      duplicateCount,
      totalMissingBefore,
      totalMissingAfter: 0,
      cleaningSummary,
      columnStats,
      correlationMatrix: { columns: corrCols, rows: corrRows },
      numericColumns,
      categoricalColumns,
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

// --- Agent 5: Real Statistical Experimentation Engine ---

export function runStatisticalTest(
  rows: Record<string, string | number | null>[],
  dataSummary: DataOutput,
  hypothesis: HypothesisItem,
  requestedTest?: StatisticalTestType,
  overrideVars?: { x?: string; y?: string; groupCol?: string }
): ExperimentResultItem {
  const testType = requestedTest || hypothesis.recommendedTest;
  const numCols = dataSummary.numericColumns;
  const catCols = dataSummary.categoricalColumns.filter((c) => !/(_id|^id$)/i.test(c));
  const alpha = 0.05;

  const findNumeric = (hint: string, fallbackIdx: number) => {
    const match = numCols.find((c) => c.toLowerCase() === hint.toLowerCase()) ||
      numCols.find((c) => hint && c.toLowerCase().includes(hint.toLowerCase().split(/[ _]/)[0]));
    return match || numCols[Math.min(fallbackIdx, numCols.length - 1)] || numCols[0];
  };

  const findCategorical = (hint: string, minGroups = 2) => {
    const candidates = catCols.filter((c) => {
      const uniq = new Set(rows.map((r) => String(r[c] ?? ''))).size;
      return uniq >= minGroups && uniq <= 8;
    });
    return candidates.find((c) => c.toLowerCase() === hint.toLowerCase()) || candidates[0];
  };

  if (rows.length < 4 || numCols.length === 0) {
    return {
      id: `exp-${hypothesis.id}`,
      hypothesisId: hypothesis.id,
      testType,
      variablesUsed: { x: overrideVars?.x || hypothesis.independentVariable, y: overrideVars?.y || hypothesis.dependentVariable },
      sampleSize: rows.length,
      statisticName: 'N/A',
      testStatistic: 0,
      pValue: 1,
      alpha,
      isSignificant: false,
      decision: 'Test Unsuitable',
      assumptionChecks: ['Insufficient numeric columns or rows for statistical calculation.'],
      unsuitableReason: 'Dataset requires at least 4 valid rows and numeric variables.',
      alternativeSuggested: 'Chi-square Test',
      details: {},
      chartData: [],
      chartType: 'bar',
      interpretation: 'Statistical test could not run because the dataset lacks sufficient numeric observations.',
    };
  }

  // 1. Independent T-test (Welch's two-sample t-test)
  if (testType === 'Independent T-test') {
    const yCol = overrideVars?.y || findNumeric(hypothesis.dependentVariable, 0);
    const gCol = overrideVars?.groupCol || findCategorical(hypothesis.independentVariable, 2);
    if (!gCol) {
      return {
        id: `exp-${hypothesis.id}`,
        hypothesisId: hypothesis.id,
        testType,
        variablesUsed: { x: hypothesis.independentVariable, y: yCol },
        sampleSize: rows.length,
        statisticName: 't',
        testStatistic: 0,
        pValue: 1,
        alpha,
        isSignificant: false,
        decision: 'Test Unsuitable',
        assumptionChecks: ['Categorical grouping column with 2 levels not found.'],
        unsuitableReason: 'Independent T-test requires a binary categorical grouping variable.',
        alternativeSuggested: 'Pearson Correlation',
        details: {},
        chartData: [],
        chartType: 'bar',
        interpretation: 'No suitable categorical grouping variable found; consider Pearson Correlation or Linear Regression.',
      };
    }
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const g = String(r[gCol] ?? '');
      const val = toNumber(r[yCol]);
      if (g && val !== null) {
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(val);
      }
    }
    const sortedGroups = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 2);
    if (sortedGroups.length < 2 || sortedGroups[0][1].length < 2 || sortedGroups[1][1].length < 2) {
      return {
        id: `exp-${hypothesis.id}`,
        hypothesisId: hypothesis.id,
        testType,
        variablesUsed: { x: gCol, y: yCol, groupCol: gCol },
        sampleSize: rows.length,
        statisticName: 't',
        testStatistic: 0,
        pValue: 1,
        alpha,
        isSignificant: false,
        decision: 'Test Unsuitable',
        assumptionChecks: ['Need at least 2 observations in each of 2 groups.'],
        unsuitableReason: 'Insufficient group counts for Welch t-test.',
        alternativeSuggested: 'ANOVA',
        details: {},
        chartData: [],
        chartType: 'bar',
        interpretation: 'Each group must contain at least 2 valid observations.',
      };
    }
    const [g1Name, g1] = sortedGroups[0];
    const [g2Name, g2] = sortedGroups[1];
    const m1 = mean(g1);
    const m2 = mean(g2);
    const v1 = variance(g1);
    const v2 = variance(g2);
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
    };
  }

  // 2. Paired T-test
  if (testType === 'Paired T-test' && numCols.length >= 2) {
    const xCol = overrideVars?.x || findNumeric('baseline', 0);
    const yCol = overrideVars?.y || numCols.find((c) => c !== xCol) || numCols[1];
    const diffs: number[] = [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of rows) {
      const a = toNumber(r[xCol]);
      const b = toNumber(r[yCol]);
      if (a !== null && b !== null) {
        xs.push(a);
        ys.push(b);
        diffs.push(b - a);
      }
    }
    const n = diffs.length;
    const md = mean(diffs);
    const sd = stdDev(diffs) || 1e-9;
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
      variablesUsed: { x: xCol, y: yCol },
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
        `Evaluated ${n} matched observation pairs (${yCol} - ${xCol}).`,
        n >= 30 ? 'Sample size satisfies CLT for mean difference normality.' : 'Inspect difference distribution for outliers.',
      ],
      details: {
        [`Mean (${xCol})`]: round(mean(xs), 3),
        [`Mean (${yCol})`]: round(mean(ys), 3),
        'Mean Difference': round(md, 3),
        'SD of Difference': round(sd, 3),
      },
      chartData: [
        { label: xCol, value: round(mean(xs), 3) },
        { label: yCol, value: round(mean(ys), 3) },
      ],
      chartType: 'bar',
      interpretation: sig
        ? `Paired measurements shifted significantly from "${xCol}" (M = ${round(mean(xs), 2)}) to "${yCol}" (M = ${round(mean(ys), 2)}), Δ = ${round(md, 2)}, t(${df}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}. Reject H0.`
        : `No statistically significant paired change was found between "${xCol}" and "${yCol}" (Δ = ${round(md, 2)}, t(${df}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}). Fail to reject H0.`,
    };
  }

  // 3. One-Way ANOVA
  if (testType === 'ANOVA') {
    const yCol = overrideVars?.y || findNumeric(hypothesis.dependentVariable, 0);
    const gCol = overrideVars?.groupCol || findCategorical(hypothesis.independentVariable, 2);
    if (!gCol) {
      return runStatisticalTest(rows, dataSummary, hypothesis, 'Linear Regression', overrideVars);
    }
    const groups = new Map<string, number[]>();
    for (const r of rows) {
      const g = String(r[gCol] ?? '');
      const v = toNumber(r[yCol]);
      if (g && v !== null) {
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(v);
      }
    }
    const entries = [...groups.entries()].filter(([, arr]) => arr.length >= 2);
    if (entries.length < 2) {
      return runStatisticalTest(rows, dataSummary, hypothesis, 'Pearson Correlation', overrideVars);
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
      variablesUsed: { x: gCol, y: yCol, groupCol: gCol },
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
        `Evaluated ${k} independent groups on "${yCol}" (total N = ${N}).`,
        'Assumes approximate homogeneity of variance across groups; verify post-hoc pairwise comparisons.',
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
        ? `One-way ANOVA indicates significant mean differences in "${yCol}" across "${gCol}" groups, F(${df1}, ${df2}) = ${round(fStat, 3)}, p = ${round(pVal, 5)}, η² = ${round(etaSq, 3)}. Reject H0.`
        : `One-way ANOVA found no significant difference in "${yCol}" across "${gCol}" groups, F(${df1}, ${df2}) = ${round(fStat, 3)}, p = ${round(pVal, 5)}. Fail to reject H0.`,
    };
  }

  // 4. Chi-square Test of Independence
  if (testType === 'Chi-square Test' && catCols.length >= 2) {
    const c1 = overrideVars?.x && catCols.includes(overrideVars.x) ? overrideVars.x : catCols[0];
    const c2 = overrideVars?.y && catCols.includes(overrideVars.y) && overrideVars.y !== c1 ? overrideVars.y : catCols[1];
    const vals1 = [...new Set(rows.map((r) => String(r[c1] ?? '')))].slice(0, 6);
    const vals2 = [...new Set(rows.map((r) => String(r[c2] ?? '')))].slice(0, 6);
    const table: number[][] = vals1.map(() => vals2.map(() => 0));
    let total = 0;
    for (const r of rows) {
      const i = vals1.indexOf(String(r[c1] ?? ''));
      const j = vals2.indexOf(String(r[c2] ?? ''));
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
      variablesUsed: { x: c1, y: c2 },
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
        ? `A statistically significant association exists between "${c1}" and "${c2}", χ²(${df}) = ${round(chi2, 3)}, p = ${round(pVal, 5)}, Cramér's V = ${round(cramersV, 3)}. Reject H0.`
        : `No statistically significant independence deviation between "${c1}" and "${c2}", χ²(${df}) = ${round(chi2, 3)}, p = ${round(pVal, 5)}. Fail to reject H0.`,
    };
  }

  // 5. Linear Regression (OLS)
  if (testType === 'Linear Regression' && numCols.length >= 2) {
    const xCol = overrideVars?.x || findNumeric(hypothesis.independentVariable, 0);
    const yCol = overrideVars?.y || numCols.find((c) => c !== xCol) || numCols[1];
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of rows) {
      const a = toNumber(r[xCol]);
      const b = toNumber(r[yCol]);
      if (a !== null && b !== null) {
        xs.push(a);
        ys.push(b);
      }
    }
    const n = xs.length;
    const mx = mean(xs);
    const my = mean(ys);
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i] - mx) ** 2;
      sxy += (xs[i] - mx) * (ys[i] - my);
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    const intercept = my - slope * mx;
    let sse = 0;
    let sst = 0;
    for (let i = 0; i < n; i++) {
      const pred = intercept + slope * xs[i];
      sse += (ys[i] - pred) ** 2;
      sst += (ys[i] - my) ** 2;
    }
    const r2 = sst === 0 ? 0 : 1 - sse / sst;
    const df = Math.max(1, n - 2);
    const mse = sse / df;
    const seSlope = Math.sqrt(mse / (sxx || 1e-9));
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
      variablesUsed: { x: xCol, y: yCol },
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
        `Fitted OLS model: ${yCol} = ${round(intercept, 3)} + ${round(slope, 3)} × ${xCol}.`,
        `Explained variance R² = ${round(r2 * 100, 1)}% across n = ${n} paired observations.`,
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
        ? `OLS linear regression confirms "${xCol}" significantly predicts "${yCol}" (β = ${round(slope, 3)}, R² = ${round(r2, 3)}, t(${df}) = ${round(tStat, 3)}, p = ${round(pVal, 5)}). Reject H0.`
        : `OLS regression shows no statistically significant linear effect of "${xCol}" on "${yCol}" (β = ${round(slope, 3)}, R² = ${round(r2, 3)}, p = ${round(pVal, 5)}). Fail to reject H0.`,
    };
  }

  // 6 & 7. Pearson or Spearman Correlation (default fallback for numeric pairs)
  const useSpearman = testType === 'Spearman Correlation';
  const xCol = overrideVars?.x || findNumeric(hypothesis.independentVariable, 0);
  const yCol = overrideVars?.y || numCols.find((c) => c !== xCol) || numCols[0];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of rows) {
    const a = toNumber(r[xCol]);
    const b = toNumber(r[yCol]);
    if (a !== null && b !== null) {
      xs.push(a);
      ys.push(b);
    }
  }
  const n = xs.length;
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
    variablesUsed: { x: xCol, y: yCol },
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
      't-approximation': round(tStat, 3),
      'Shared Variance (r²)': round(rVal * rVal, 4),
    },
    chartData: xs.slice(0, 60).map((xv, i) => ({
      label: String(round(xv, 2)),
      value: round(ys[i], 3),
    })),
    chartType: 'scatter',
    interpretation: sig
      ? `A statistically significant ${rVal >= 0 ? 'positive' : 'negative'} ${useSpearman ? 'monotonic' : 'linear'} correlation was measured between "${xCol}" and "${yCol}" (${useSpearman ? 'ρ' : 'r'} = ${round(rVal, 3)}, p = ${round(pVal, 5)}, 95% CI [${round(ciLow, 2)}, ${round(ciHigh, 2)}]). Reject H0.`
      : `No statistically significant correlation was detected between "${xCol}" and "${yCol}" (${useSpearman ? 'ρ' : 'r'} = ${round(rVal, 3)}, p = ${round(pVal, 5)}). Fail to reject H0.`,
  };
}
