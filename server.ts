import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (Interactions API)
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Reconstruct abstract from OpenAlex inverted index
function reconstructOpenAlexAbstract(inv?: Record<string, number[]> | null): string {
  if (!inv || typeof inv !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inv)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (pos >= 0 && pos < 600) words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 750);
}

interface RealPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  abstract: string;
  venue: string;
  citationCount: number;
  doi?: string;
  url: string;
  source: 'OpenAlex' | 'Crossref' | 'Semantic Scholar';
}

async function fetchWithTimeout(url: string, opts: RequestInit = {}, ms = 9000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchOpenAlex(query: string, limit = 8): Promise<RealPaper[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&sort=relevance_score:desc`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'ResearchFlowAI/1.0 (mailto:researchflow@example.edu)' },
  });
  if (!res.ok) throw new Error(`OpenAlex returned HTTP ${res.status}`);
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const works = data.results || [];
  return works
    .filter((w) => typeof w.title === 'string' && w.title.trim().length > 0)
    .map((w, idx) => {
      const authorships = Array.isArray(w.authorships) ? w.authorships : [];
      const authors = authorships
        .slice(0, 5)
        .map((a) => String((a as { author?: { display_name?: string } })?.author?.display_name || ''))
        .filter(Boolean);
      const primaryLoc = w.primary_location as { source?: { display_name?: string }; landing_page_url?: string } | undefined;
      const doiRaw = typeof w.doi === 'string' ? w.doi : undefined;
      const doiClean = doiRaw ? doiRaw.replace(/^https?:\/\/doi\.org\//i, '') : undefined;
      const abstract = reconstructOpenAlexAbstract(w.abstract_inverted_index as Record<string, number[]> | undefined);
      return {
        id: String(w.id || `oa-${idx}`),
        title: String(w.title),
        authors: authors.length ? authors : ['Author listing unavailable'],
        year: typeof w.publication_year === 'number' ? w.publication_year : null,
        abstract: abstract || 'Abstract unavailable via OpenAlex index.',
        venue: primaryLoc?.source?.display_name || 'Peer-reviewed venue (OpenAlex)',
        citationCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : 0,
        doi: doiClean,
        url: doiRaw || primaryLoc?.landing_page_url || String(w.id || ''),
        source: 'OpenAlex' as const,
      };
    });
}

async function searchCrossref(query: string, limit = 5): Promise<RealPaper[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'ResearchFlowAI/1.0 (mailto:researchflow@example.edu)' },
  });
  if (!res.ok) throw new Error(`Crossref returned HTTP ${res.status}`);
  const data = (await res.json()) as { message?: { items?: Array<Record<string, unknown>> } };
  const items = data.message?.items || [];
  return items
    .filter((item) => Array.isArray(item.title) && item.title.length > 0)
    .map((item, idx) => {
      const authorsRaw = Array.isArray(item.author) ? item.author : [];
      const authors = authorsRaw
        .slice(0, 5)
        .map((a) => {
          const ao = a as { given?: string; family?: string };
          return `${ao.given || ''} ${ao.family || ''}`.trim();
        })
        .filter(Boolean);
      const issued = item.issued as { 'date-parts'?: number[][] } | undefined;
      const year = issued?.['date-parts']?.[0]?.[0] ?? null;
      const container = Array.isArray(item['container-title']) ? String(item['container-title'][0] || '') : '';
      const doi = typeof item.DOI === 'string' ? item.DOI : undefined;
      const rawAbs = typeof item.abstract === 'string' ? item.abstract.replace(/<[^>]+>/g, '').trim() : '';
      return {
        id: doi ? `cr-${doi}` : `cr-${idx}`,
        title: String((item.title as string[])[0]),
        authors: authors.length ? authors : ['Author listing unavailable'],
        year: typeof year === 'number' ? year : null,
        abstract: rawAbs ? rawAbs.slice(0, 750) : 'Abstract metadata not deposited in Crossref.',
        venue: container || 'Crossref indexed publication',
        citationCount: typeof item['is-referenced-by-count'] === 'number' ? item['is-referenced-by-count'] : 0,
        doi,
        url: doi ? `https://doi.org/${doi}` : String(item.URL || ''),
        source: 'Crossref' as const,
      };
    });
}

async function searchSemanticScholar(query: string, limit = 5): Promise<RealPaper[]> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=title,authors,year,abstract,venue,citationCount,externalIds,url`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'ResearchFlowAI/1.0' },
  }, 7000);
  if (!res.ok) throw new Error(`Semantic Scholar returned HTTP ${res.status}`);
  const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
  const items = data.data || [];
  return items
    .filter((p) => typeof p.title === 'string' && p.title.trim().length > 0)
    .map((p, idx) => {
      const authorsRaw = Array.isArray(p.authors) ? p.authors : [];
      const authors = authorsRaw
        .slice(0, 5)
        .map((a) => String((a as { name?: string })?.name || ''))
        .filter(Boolean);
      const extIds = p.externalIds as { DOI?: string } | undefined;
      return {
        id: String(p.paperId || `s2-${idx}`),
        title: String(p.title),
        authors: authors.length ? authors : ['Author listing unavailable'],
        year: typeof p.year === 'number' ? p.year : null,
        abstract: typeof p.abstract === 'string' && p.abstract.trim() ? p.abstract.slice(0, 750) : 'Abstract unavailable via Semantic Scholar.',
        venue: typeof p.venue === 'string' && p.venue.trim() ? p.venue : 'Semantic Scholar indexed',
        citationCount: typeof p.citationCount === 'number' ? p.citationCount : 0,
        doi: extIds?.DOI,
        url: typeof p.url === 'string' ? p.url : (extIds?.DOI ? `https://doi.org/${extIds.DOI}` : ''),
        source: 'Semantic Scholar' as const,
      };
    });
}

// Safely extract JSON from LLM output
function safeJsonParse(raw: string): Record<string, unknown> | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

// Multi-provider LLM runner (Gemini Interactions API default, optional Groq/OpenAI/Anthropic if env configured)
async function callConfiguredLLM(
  provider: string,
  systemInstruction: string,
  prompt: string,
  schema?: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; providerUsed: string; fallbackNotice?: string }> {
  const tryExternal = async (): Promise<string | null> => {
    if (provider === 'openai' && process.env.OPENAI_API_KEY) {
      const r = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: prompt },
          ],
        }),
      }, 25000);
      if (r.ok) {
        const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        return j.choices?.[0]?.message?.content || null;
      }
    }
    if (provider === 'groq' && process.env.GROQ_API_KEY) {
      const r = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: prompt },
          ],
        }),
      }, 25000);
      if (r.ok) {
        const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        return j.choices?.[0]?.message?.content || null;
      }
    }
    if (provider === 'anthropic' && process.env.ANTHROPIC_API_KEY) {
      const r = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-20241022',
          max_tokens: 2400,
          system: `${systemInstruction} Respond strictly with a valid JSON object.`,
          messages: [{ role: 'user', content: prompt }],
        }),
      }, 25000);
      if (r.ok) {
        const j = (await r.json()) as { content?: Array<{ text?: string }> };
        return j.content?.[0]?.text || null;
      }
    }
    return null;
  };

  if (provider === 'offline') {
    return {
      data: null,
      providerUsed: 'Offline Deterministic Engine',
      fallbackNotice: 'Running in deterministic offline analytical mode as selected.',
    };
  }

  let fallbackNotice: string | undefined;
  if (['openai', 'groq', 'anthropic'].includes(provider)) {
    try {
      const rawExt = await tryExternal();
      if (rawExt) {
        const parsed = safeJsonParse(rawExt);
        if (parsed) return { data: parsed, providerUsed: provider.toUpperCase() };
      }
      fallbackNotice = `${provider.toUpperCase()} API key is not configured on the server; routed via Gemini server engine.`;
    } catch (err) {
      fallbackNotice = `${provider.toUpperCase()} call failed (${err instanceof Error ? err.message : 'network error'}); routed via Gemini server engine.`;
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      data: null,
      providerUsed: 'Offline Deterministic Engine',
      fallbackNotice: fallbackNotice || 'Server AI key not configured; using deterministic analytical fallback.',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: schema
        ? { type: 'text', mime_type: 'application/json', schema }
        : { type: 'text', mime_type: 'application/json' },
    });
    const parsed = safeJsonParse(interaction.output_text || '');
    if (!parsed) {
      return {
        data: null,
        providerUsed: 'Offline Deterministic Engine',
        fallbackNotice: 'Structured JSON parse fallback engaged after non-JSON model output.',
      };
    }
    return { data: parsed, providerUsed: 'Gemini (Server)', fallbackNotice };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Gemini interaction error:', msg);
    return {
      data: null,
      providerUsed: 'Offline Deterministic Engine',
      fallbackNotice: `Gemini API call encountered an error (${msg.slice(0, 120)}). Deterministic fallback used to preserve workflow integrity.`,
    };
  }
}

// Deterministic scientific fallback builders (clearly labeled, never fabricate fake citations or fake p-values!)
function buildOfflineAgentOutput(agentId: string, ctx: Record<string, unknown>): Record<string, unknown> {
  const project = (ctx.project || {}) as Record<string, string>;
  const papers = (ctx.papers || []) as RealPaper[];
  const dataSummary = (ctx.dataSummary || null) as {
    rowCount?: number;
    fileName?: string;
    numericColumns?: string[];
    categoricalColumns?: string[];
    overview?: string;
    cleaningSummary?: string[];
    sourceType?: string;
  } | null;
  const hypotheses = (ctx.hypotheses || []) as Array<Record<string, string>>;
  const experiments = (ctx.experiments || []) as Array<Record<string, unknown>>;

  const title = project.title || 'Untitled Research Study';
  const domain = project.domain || 'Scientific Research';
  const question = project.researchQuestion || 'How do primary independent variables influence the measured outcome?';

  if (agentId === 'lead') {
    return {
      researchSummary: `Structured ${project.researchType || 'Quantitative'} ${project.researchApproach || 'Experimental'} study investigating "${title}" within ${domain}. Primary inquiry: ${question}`,
      refinedObjectives: (project.objectives || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5)
        .concat(
          project.objectives?.trim()
            ? []
            : [
                `Retrieve and synthesize peer-reviewed literature related to ${domain}.`,
                'Audit, clean, and characterize the empirical dataset non-destructively.',
                'Formulate falsifiable null (H0) and alternative (H1) hypotheses.',
                'Execute appropriate inferential statistical tests at α = 0.05.',
                'Evaluate methodological validity and compile a reproducible report.',
              ]
        ),
      recommendedMethodology: `Apply a ${project.researchApproach || 'Experimental'} ${project.researchType || 'Quantitative'} design combining automated API literature synthesis (OpenAlex, Crossref, Semantic Scholar), non-destructive exploratory data analysis, exact parametric/non-parametric testing, and independent Critic review.`,
      researchPlan: [
        { phase: 'Phase 1', objective: 'Discover peer-reviewed prior work and gaps', assignedAgent: 'Literature Agent', deliverable: 'Annotated bibliography & gap matrix' },
        { phase: 'Phase 2', objective: 'Inspect, clean, and summarize dataset variables', assignedAgent: 'Data Agent', deliverable: 'EDA & correlation report' },
        { phase: 'Phase 3', objective: 'Translate findings into testable H0/H1 pairs', assignedAgent: 'Hypothesis Agent', deliverable: 'Structured hypothesis specifications' },
        { phase: 'Phase 4', objective: 'Compute exact test statistics and p-values', assignedAgent: 'Experiment Agent', deliverable: 'Statistical results & visualizations' },
        { phase: 'Phase 5', objective: 'Audit validity, assumptions, and consistency', assignedAgent: 'Critic Agent', deliverable: 'Quality evaluation & revision triggers' },
        { phase: 'Phase 6', objective: 'Assemble structured scientific manuscript', assignedAgent: 'Report Agent', deliverable: 'PDF/DOCX exportable report' },
      ],
      taskAssignments: [
        { agent: 'Literature Agent', task: `Search scholarly APIs for "${title}"`, dependsOn: ['Research Lead Agent'] },
        { agent: 'Data Agent', task: 'Run cleaning and descriptive EDA on working dataset copy', dependsOn: ['Research Lead Agent'] },
        { agent: 'Hypothesis Agent', task: 'Formulate testable H0/H1 hypotheses linked to columns', dependsOn: ['Literature Agent', 'Data Agent'] },
        { agent: 'Experiment Agent', task: 'Execute inferential tests directly on cleaned records', dependsOn: ['Hypothesis Agent'] },
        { agent: 'Critic Agent', task: 'Verify statistical assumptions and citation grounding', dependsOn: ['Experiment Agent'] },
        { agent: 'Report Agent', task: 'Compile verified outputs into 15-section report', dependsOn: ['Critic Agent'] },
      ],
    };
  }

  if (agentId === 'literature') {
    const paperTitles = papers.map((p) => `"${p.title}" (${p.year ?? 'n.d.'})`).slice(0, 5);
    return {
      literatureReview: papers.length
        ? `A total of ${papers.length} real scholarly records were retrieved from external academic indexes for "${title}". Representative works include ${paperTitles.join('; ')}. Retrieved metadata establishes the baseline empirical context, while detailed full-text replication checks remain outside abstract-level metadata retrieval.`
        : 'No external peer-reviewed papers matched the query during live API retrieval. Broaden domain keywords and re-run the Literature Agent.',
      commonFindings: papers.length
        ? [
            `Active peer-reviewed literature across ${new Set(papers.map((p) => p.venue)).size} venues examines "${domain}".`,
            `Publication span covers ${Math.min(...papers.map((p) => p.year || 9999))}–${Math.max(...papers.map((p) => p.year || 0))}.`,
            'Recent studies emphasize reproducible empirical validation and transparent statistical reporting.',
          ]
        : ['Insufficient retrieved papers to synthesize cross-study findings.'],
      methodologyComparison: papers.length
        ? `Retrieved abstracts span empirical, comparative, and computational modeling designs. Citation counts range from ${Math.min(...papers.map((p) => p.citationCount))} to ${Math.max(...papers.map((p) => p.citationCount))}, reflecting varying maturity across sub-topics.`
        : 'Cannot compare methodologies without retrieved papers.',
      researchGaps: [
        'Abstract-level literature often omits complete assumption diagnostics (normality, heteroscedasticity) and effect sizes.',
        'Cross-domain reproducibility on independent datasets remains under-reported.',
        `Limited automated integration tying "${question.slice(0, 80)}" directly to open reproducible hypothesis testing.`,
      ],
      limitationsOfExistingWork: [
        'API retrieval captures title/abstract/citation metadata rather than full-text supplementary tables.',
        'Potential indexing bias toward English-language open-access publications.',
      ],
      paperSummaries: papers.map((p) => ({
        id: p.id,
        summary: p.abstract ? `${p.abstract.slice(0, 180)}${p.abstract.length > 180 ? '...' : ''}` : 'Abstract not provided by indexing source.',
      })),
    };
  }

  if (agentId === 'hypothesis') {
    const nums = dataSummary?.numericColumns || ['outcome_metric', 'predictor_variable'];
    const cats = (dataSummary?.categoricalColumns || []).filter((c) => !/(_id|^id$)/i.test(c));
    const dep = nums[nums.length - 1] || nums[0] || 'dependent_variable';
    const indNum = nums.find((c) => c !== dep) || nums[0] || 'independent_variable';
    const indCat = cats[0];

    const list: Array<Record<string, string>> = [];
    if (indCat) {
      list.push({
        id: 'H1',
        title: `Group Difference in ${dep} by ${indCat}`,
        statement: `Mean values of ${dep} differ significantly across levels of ${indCat}.`,
        nullHypothesis: `H0: μ(${dep}) is equal across all observed groups of ${indCat}.`,
        alternativeHypothesis: `H1: At least one group of ${indCat} exhibits a statistically different mean ${dep}.`,
        independentVariable: indCat,
        dependentVariable: dep,
        expectedRelationship: 'Significant between-group mean divergence',
        recommendedTest: 'ANOVA',
        reasoning: `Tests whether categorical factor "${indCat}" explains measurable variance in numeric outcome "${dep}".`,
      });
    }
    if (nums.length >= 2) {
      list.push({
        id: `H${list.length + 1}`,
        title: `Linear Association Between ${indNum} and ${dep}`,
        statement: `Changes in ${indNum} are significantly associated with changes in ${dep}.`,
        nullHypothesis: `H0: The population Pearson correlation ρ(${indNum}, ${dep}) = 0.`,
        alternativeHypothesis: `H1: The population Pearson correlation ρ(${indNum}, ${dep}) ≠ 0.`,
        independentVariable: indNum,
        dependentVariable: dep,
        expectedRelationship: 'Statistically significant linear relationship',
        recommendedTest: 'Pearson Correlation',
        reasoning: `Evaluates linear strength and direction between two continuous variables in the cleaned dataset.`,
      });
      list.push({
        id: `H${list.length + 1}`,
        title: `Predictive Effect of ${indNum} on ${dep}`,
        statement: `${indNum} serves as a statistically significant linear predictor of ${dep}.`,
        nullHypothesis: `H0: Regression slope β = 0 (no predictive linear effect).`,
        alternativeHypothesis: `H1: Regression slope β ≠ 0 (significant predictive effect).`,
        independentVariable: indNum,
        dependentVariable: dep,
        expectedRelationship: 'Non-zero OLS regression slope',
        recommendedTest: 'Linear Regression',
        reasoning: `Quantifies effect magnitude (slope β), R² variance explained, and 95% confidence interval.`,
      });
    }
    return {
      hypotheses: list.length ? list : [
        {
          id: 'H1',
          title: 'Primary Empirical Relationship',
          statement: question,
          nullHypothesis: 'H0: No statistically significant effect exists in the sampled observations.',
          alternativeHypothesis: 'H1: A statistically significant effect exists in the sampled observations.',
          independentVariable: indNum,
          dependentVariable: dep,
          expectedRelationship: 'Significant non-zero association',
          recommendedTest: 'Pearson Correlation',
          reasoning: 'Default parametric relationship test based on available variables.',
        },
      ],
      variableMappingNotes: `Mapped hypotheses directly to observed dataset columns (${nums.length} numeric, ${cats.length} categorical).`,
    };
  }

  if (agentId === 'critic') {
    const issues: Array<{ severity: 'High' | 'Medium' | 'Low'; area: string; issue: string; targetAgent: string }> = [];
    if (papers.length === 0) {
      issues.push({ severity: 'High', area: 'Literature', issue: 'No real scholarly papers were retrieved. Literature gap analysis lacks external grounding.', targetAgent: 'literature' });
    }
    if (dataSummary?.sourceType === 'synthetic_sample') {
      issues.push({ severity: 'Medium', area: 'Dataset Provenance', issue: 'Analysis used a generated sample dataset rather than user-collected empirical observations. Results demonstrate workflow validity only.', targetAgent: 'data' });
    }
    if ((dataSummary?.rowCount || 0) < 30) {
      issues.push({ severity: 'Medium', area: 'Statistical Power', issue: `Small sample size (n = ${dataSummary?.rowCount || 0}) increases Type II error risk and limits normality assumptions.`, targetAgent: 'experiment' });
    }
    const unsuitable = experiments.filter((e) => e.decision === 'Test Unsuitable');
    if (unsuitable.length > 0) {
      issues.push({ severity: 'High', area: 'Experiment', issue: `${unsuitable.length} statistical test(s) were unsuitable for available column types.`, targetAgent: 'experiment' });
    }
    if (issues.length === 0) {
      issues.push({ severity: 'Low', area: 'Multiple Testing', issue: 'Consider applying Bonferroni or Holm correction when evaluating multiple hypotheses concurrently.', targetAgent: 'experiment' });
    }

    const hasHigh = issues.some((i) => i.severity === 'High');
    return {
      reviewStatus: hasHigh ? 'Needs Revision' : 'Approved with Limitations',
      qualitySummary: `Evaluated ${papers.length} retrieved reference(s), dataset integrity (n = ${dataSummary?.rowCount ?? 0}), ${hypotheses.length} hypothesis/hypotheses, and ${experiments.length} statistical calculation(s).`,
      dataQualityEvaluation: dataSummary?.overview || 'Dataset metadata unavailable for inspection.',
      methodologyEvaluation: `Research design (${project.researchType} / ${project.researchApproach}) aligns with inferential hypothesis testing, provided observational associations are not over-interpreted as causal claims.`,
      statisticalValidation: experiments.length
        ? `All ${experiments.length} reported test statistic(s) and p-value(s) were calculated deterministically from working dataset rows. Significant results at α = 0.05: ${experiments.filter((e) => e.isSignificant).length}/${experiments.length}.`
        : 'No completed statistical experiments available to validate.',
      identifiedIssues: issues,
      limitations: [
        'Automated retrieval evaluates scholarly abstracts and metadata, not full-text PDF appendices.',
        'Statistical assumption diagnostics (e.g. Shapiro-Wilk, Levene, residual autocorrelation) require visual confirmation on real field data.',
      ],
      improvementSuggestions: [
        'Upload primary empirical CSV/XLSX data collected under documented sampling protocols.',
        'Supplement inferential p-values with domain-specific practical significance thresholds and replication trials.',
      ],
      unverifiableClaims: [
        'Causal mechanisms cannot be established solely from observational correlation or cross-sectional regression.',
      ],
      revisionTargets: hasHigh ? [...new Set(issues.filter((i) => i.severity === 'High').map((i) => i.targetAgent))] : [],
    };
  }

  // Final Report fallback
  const sigCount = experiments.filter((e) => e.isSignificant).length;
  return {
    title,
    abstract: `This automated scientific report investigates "${title}" (${domain}) using a ${project.researchType} ${project.researchApproach} methodology orchestrated across seven specialized ResearchFlow AI agents. ${papers.length} real scholarly references were retrieved from academic APIs, and ${experiments.length} exact statistical test(s) were executed on ${dataSummary?.rowCount ?? 0} dataset records (${sigCount} rejecting H0 at α = 0.05).`,
    introduction: `Scientific research traditionally splits literature discovery, data cleaning, hypothesis design, statistical testing, and manuscript drafting across disconnected tools. This study applies a coordinated multi-agent workflow to answer: ${question}`,
    problemStatement: question,
    researchObjectives: project.objectives || '1. Synthesize relevant literature. 2. Audit dataset quality. 3. Formulate and test empirical hypotheses. 4. Validate rigor via independent Critic audit.',
    literatureReview: papers.length
      ? papers.map((p, i) => `[${i + 1}] ${p.title} (${p.year ?? 'n.d.'}), ${p.venue} — Citations: ${p.citationCount}. ${p.abstract.slice(0, 220)}`).join('\n\n')
      : 'No external references retrieved during this workflow run.',
    researchGap: 'Abstract-level literature highlights a continuing need for reproducible, assumption-checked statistical pipelines linking peer-reviewed gaps directly to open empirical datasets.',
    researchMethodology: `Design: ${project.researchType} · Approach: ${project.researchApproach}. Literature retrieved via OpenAlex, Crossref, and Semantic Scholar APIs. Data processed non-destructively (duplicate check, median/mode imputation on isolated copy). Inferential tests calculated with exact Student-t, F, and Chi-square CDF evaluations at α = 0.05.`,
    datasetDescription: dataSummary
      ? `File: ${dataSummary.fileName} (${dataSummary.sourceType === 'synthetic_sample' ? 'Synthetic demonstration sample' : 'User-uploaded dataset'}). ${dataSummary.overview}`
      : 'No dataset processed.',
    hypothesisSection: hypotheses.length
      ? hypotheses.map((h) => `${h.id}: ${h.statement}\nH0: ${h.nullHypothesis}\nH1: ${h.alternativeHypothesis}\nTest: ${h.recommendedTest}`).join('\n\n')
      : 'No hypotheses generated.',
    experimentalResults: experiments.length
      ? experiments.map((e) => `${e.testType} (${e.hypothesisId}): ${e.statisticName} = ${e.testStatistic}, p = ${e.pValue}, n = ${e.sampleSize} — ${e.decision}. ${e.interpretation}`).join('\n\n')
      : 'No statistical experiments executed.',
    discussion: experiments.length
      ? `Across ${experiments.length} statistical experiment(s), ${sigCount} yielded p < 0.05. Findings must be interpreted alongside effect sizes, confidence intervals, and dataset provenance (${dataSummary?.sourceType === 'synthetic_sample' ? 'synthetic sample' : 'uploaded empirical file'}).`
      : 'Insufficient experimental outputs for empirical discussion.',
    criticEvaluation: `Quality evaluation flagged ${dataSummary?.sourceType === 'synthetic_sample' ? 'synthetic sample provenance and ' : ''}standard multiple-testing and abstract-level literature limitations for transparent scholarly reporting.`,
    conclusion: `ResearchFlow AI successfully executed an end-to-end reproducible workflow for "${title}". All reported metrics derive directly from retrieved metadata and exact dataset computations without fabricated citations or simulated p-values.`,
    limitations: 'Live literature review reflects indexed abstracts/metadata rather than full texts. External validity depends on the empirical sampling quality of the underlying dataset.',
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // 1. Health & capability check (never exposes actual API keys)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      providers: {
        gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        openai: Boolean(process.env.OPENAI_API_KEY),
        groq: Boolean(process.env.GROQ_API_KEY),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
        offline: true,
      },
      literatureApis: ['OpenAlex', 'Crossref', 'Semantic Scholar'],
    });
  });

  // 2. Real scientific paper retrieval endpoint
  app.post('/api/literature/search', async (req, res) => {
    try {
      const query = String(req.body?.query || '').trim();
      const limit = Math.min(12, Math.max(3, Number(req.body?.limit || 8)));
      if (query.length < 3) {
        return res.status(400).json({ error: 'Search query must be at least 3 characters.' });
      }

      const sourcesQueried: string[] = [];
      const sourceErrors: string[] = [];
      const collected: RealPaper[] = [];

      const [oaRes, crRes, s2Res] = await Promise.allSettled([
        searchOpenAlex(query, limit),
        searchCrossref(query, Math.min(5, limit)),
        searchSemanticScholar(query, Math.min(5, limit)),
      ]);

      sourcesQueried.push('OpenAlex', 'Crossref', 'Semantic Scholar');
      if (oaRes.status === 'fulfilled') collected.push(...oaRes.value);
      else sourceErrors.push(`OpenAlex: ${oaRes.reason instanceof Error ? oaRes.reason.message : 'unavailable'}`);

      if (crRes.status === 'fulfilled') collected.push(...crRes.value);
      else sourceErrors.push(`Crossref: ${crRes.reason instanceof Error ? crRes.reason.message : 'unavailable'}`);

      if (s2Res.status === 'fulfilled') collected.push(...s2Res.value);
      else sourceErrors.push(`Semantic Scholar: ${s2Res.reason instanceof Error ? s2Res.reason.message : 'rate-limited'}`);

      // Deduplicate by normalized title
      const seenTitles = new Set<string>();
      const papers: RealPaper[] = [];
      for (const p of collected) {
        const key = p.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
        if (!key || seenTitles.has(key)) continue;
        seenTitles.add(key);
        papers.push(p);
      }

      papers.sort((a, b) => (b.citationCount || 0) - (a.citationCount || 0));

      return res.json({
        queryUsed: query,
        papers: papers.slice(0, 12),
        sourcesQueried,
        sourceErrors,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Literature retrieval error',
      });
    }
  });

  // 3. Multi-agent execution endpoint (7 specialized agents)
  app.post('/api/agents/run', async (req, res) => {
    try {
      const agentId = String(req.body?.agentId || '');
      const provider = String(req.body?.provider || 'gemini');
      const context = (req.body?.context || {}) as Record<string, unknown>;

      const validAgents = ['lead', 'literature', 'data', 'hypothesis', 'experiment', 'critic', 'report'];
      if (!validAgents.includes(agentId)) {
        return res.status(400).json({ error: `Invalid agentId: ${agentId}` });
      }

      // Data & Experiment calculations run deterministically on actual dataset values;
      // AI provides synthesis/interpretation alongside real stats.
      if (agentId === 'data') {
        const dataSummary = (context.dataSummary || {}) as Record<string, unknown>;
        const llm = await callConfiguredLLM(
          provider,
          'You are the Data Agent in ResearchFlow AI. Interpret the provided REAL descriptive statistics and correlation matrix conservatively. Return JSON with key "aiInterpretation" (string). Never invent numbers not present in the input.',
          `Dataset summary: ${JSON.stringify(dataSummary).slice(0, 3500)}`,
          {
            type: 'object',
            properties: { aiInterpretation: { type: 'string' } },
            required: ['aiInterpretation'],
          }
        );
        return res.json({
          agentId,
          output: {
            aiInterpretation:
              (llm.data?.aiInterpretation as string) ||
              `Exploratory analysis completed on ${String(dataSummary.rowCount || 0)} cleaned rows. Inspect the descriptive table and Pearson correlation matrix to assess skewness, variance, and multicollinearity before hypothesis testing.`,
          },
          providerUsed: llm.providerUsed,
          fallbackNotice: llm.fallbackNotice,
        });
      }

      if (agentId === 'experiment') {
        const experiments = (context.experiments || []) as Array<Record<string, unknown>>;
        const llm = await callConfiguredLLM(
          provider,
          'You are the Experiment Agent in ResearchFlow AI. Summarize ONLY the exact calculated statistical results provided. Never alter or fabricate p-values, t-statistics, or sample sizes. Return JSON with key "overallSummary" (string).',
          `Exact computed statistical experiments: ${JSON.stringify(experiments).slice(0, 4000)}`,
          {
            type: 'object',
            properties: { overallSummary: { type: 'string' } },
            required: ['overallSummary'],
          }
        );
        return res.json({
          agentId,
          output: {
            overallSummary:
              (llm.data?.overallSummary as string) ||
              `Executed ${experiments.length} exact statistical test(s) on the cleaned working dataset. ${experiments.filter((e) => e.isSignificant).length} test(s) met statistical significance at α = 0.05.`,
          },
          providerUsed: llm.providerUsed,
          fallbackNotice: llm.fallbackNotice,
        });
      }

      const project = (context.project || {}) as Record<string, unknown>;
      const papers = (context.papers || []) as RealPaper[];
      const dataSummary = context.dataSummary || null;
      const hypotheses = context.hypotheses || [];
      const experiments = context.experiments || [];
      const critic = context.critic || null;

      let sysPrompt = '';
      let userPrompt = '';
      let schema: Record<string, unknown> | undefined;

      if (agentId === 'lead') {
        sysPrompt = 'You are the Research Lead Agent, principal coordinator of a 7-agent scientific automation team. Analyze the problem and output a rigorous JSON research plan.';
        userPrompt = `Project: ${JSON.stringify(project)}`;
        schema = {
          type: 'object',
          properties: {
            researchSummary: { type: 'string' },
            refinedObjectives: { type: 'array', items: { type: 'string' } },
            recommendedMethodology: { type: 'string' },
            researchPlan: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  phase: { type: 'string' },
                  objective: { type: 'string' },
                  assignedAgent: { type: 'string' },
                  deliverable: { type: 'string' },
                },
                required: ['phase', 'objective', 'assignedAgent', 'deliverable'],
              },
            },
            taskAssignments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  agent: { type: 'string' },
                  task: { type: 'string' },
                  dependsOn: { type: 'array', items: { type: 'string' } },
                },
                required: ['agent', 'task', 'dependsOn'],
              },
            },
          },
          required: ['researchSummary', 'refinedObjectives', 'recommendedMethodology', 'researchPlan', 'taskAssignments'],
        };
      } else if (agentId === 'literature') {
        sysPrompt = 'You are the Literature Agent. Synthesize ONLY the real retrieved scientific papers provided below. Never invent papers, authors, DOIs, or claims. Distinguish retrieved facts from synthesis.';
        userPrompt = `Research Project: ${JSON.stringify(project)}\nRetrieved Real Papers: ${JSON.stringify(papers.map((p) => ({ id: p.id, title: p.title, year: p.year, venue: p.venue, citationCount: p.citationCount, abstract: p.abstract.slice(0, 350) })))}`;
        schema = {
          type: 'object',
          properties: {
            literatureReview: { type: 'string' },
            commonFindings: { type: 'array', items: { type: 'string' } },
            methodologyComparison: { type: 'string' },
            researchGaps: { type: 'array', items: { type: 'string' } },
            limitationsOfExistingWork: { type: 'array', items: { type: 'string' } },
            paperSummaries: {
              type: 'array',
              items: {
                type: 'object',
                properties: { id: { type: 'string' }, summary: { type: 'string' } },
                required: ['id', 'summary'],
              },
            },
          },
          required: ['literatureReview', 'commonFindings', 'methodologyComparison', 'researchGaps', 'limitationsOfExistingWork'],
        };
      } else if (agentId === 'hypothesis') {
        sysPrompt = 'You are the Hypothesis Agent. Formulate 2 to 4 testable scientific hypotheses grounded in the research question and EXACT column names present in the dataset summary. Each recommendedTest MUST be one of: "Independent T-test", "Paired T-test", "Chi-square Test", "ANOVA", "Pearson Correlation", "Spearman Correlation", "Linear Regression".';
        userPrompt = `Project: ${JSON.stringify(project)}\nDataset Columns/Stats: ${JSON.stringify(dataSummary).slice(0, 2600)}\nPapers count: ${papers.length}`;
        schema = {
          type: 'object',
          properties: {
            hypotheses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  statement: { type: 'string' },
                  nullHypothesis: { type: 'string' },
                  alternativeHypothesis: { type: 'string' },
                  independentVariable: { type: 'string' },
                  dependentVariable: { type: 'string' },
                  expectedRelationship: { type: 'string' },
                  recommendedTest: { type: 'string' },
                  reasoning: { type: 'string' },
                },
                required: ['id', 'title', 'statement', 'nullHypothesis', 'alternativeHypothesis', 'independentVariable', 'dependentVariable', 'expectedRelationship', 'recommendedTest', 'reasoning'],
              },
            },
            variableMappingNotes: { type: 'string' },
          },
          required: ['hypotheses', 'variableMappingNotes'],
        };
      } else if (agentId === 'critic') {
        sysPrompt = 'You are the Critic Agent, a rigorous peer-review quality evaluator. Do NOT rubber-stamp results. Identify methodological, statistical, sample-size, provenance, and literature weaknesses objectively. reviewStatus must be "Approved", "Approved with Limitations", or "Needs Revision". targetAgent must be one of "lead","literature","data","hypothesis","experiment","critic","report".';
        userPrompt = `Project: ${JSON.stringify(project)}\nPapers retrieved: ${papers.length}\nDataset summary: ${JSON.stringify(dataSummary).slice(0, 1800)}\nHypotheses: ${JSON.stringify(hypotheses).slice(0, 1400)}\nCalculated Experiments: ${JSON.stringify(experiments).slice(0, 2000)}`;
        schema = {
          type: 'object',
          properties: {
            reviewStatus: { type: 'string' },
            qualitySummary: { type: 'string' },
            dataQualityEvaluation: { type: 'string' },
            methodologyEvaluation: { type: 'string' },
            statisticalValidation: { type: 'string' },
            identifiedIssues: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  severity: { type: 'string' },
                  area: { type: 'string' },
                  issue: { type: 'string' },
                  targetAgent: { type: 'string' },
                },
                required: ['severity', 'area', 'issue', 'targetAgent'],
              },
            },
            limitations: { type: 'array', items: { type: 'string' } },
            improvementSuggestions: { type: 'array', items: { type: 'string' } },
            unverifiableClaims: { type: 'array', items: { type: 'string' } },
            revisionTargets: { type: 'array', items: { type: 'string' } },
          },
          required: ['reviewStatus', 'qualitySummary', 'dataQualityEvaluation', 'methodologyEvaluation', 'statisticalValidation', 'identifiedIssues', 'limitations', 'improvementSuggestions', 'unverifiableClaims', 'revisionTargets'],
        };
      } else if (agentId === 'report') {
        sysPrompt = 'You are the Report Agent. Draft a formal, rigorous 14-section academic research report using ONLY verified data, retrieved papers, exact calculated test statistics, and critic findings provided. Never invent references or numeric results. If any section lacks data, state so transparently.';
        userPrompt = `Project: ${JSON.stringify(project)}\nReal Papers: ${JSON.stringify(papers.map((p) => ({ title: p.title, authors: p.authors, year: p.year, venue: p.venue })))}\nDataset: ${JSON.stringify(dataSummary).slice(0, 1500)}\nHypotheses: ${JSON.stringify(hypotheses).slice(0, 1200)}\nExact Statistical Results: ${JSON.stringify(experiments).slice(0, 2000)}\nCritic Audit: ${JSON.stringify(critic).slice(0, 1400)}`;
        schema = {
          type: 'object',
          properties: {
            title: { type: 'string' },
            abstract: { type: 'string' },
            introduction: { type: 'string' },
            problemStatement: { type: 'string' },
            researchObjectives: { type: 'string' },
            literatureReview: { type: 'string' },
            researchGap: { type: 'string' },
            researchMethodology: { type: 'string' },
            datasetDescription: { type: 'string' },
            hypothesisSection: { type: 'string' },
            experimentalResults: { type: 'string' },
            discussion: { type: 'string' },
            criticEvaluation: { type: 'string' },
            conclusion: { type: 'string' },
            limitations: { type: 'string' },
          },
          required: [
            'title', 'abstract', 'introduction', 'problemStatement', 'researchObjectives',
            'literatureReview', 'researchGap', 'researchMethodology', 'datasetDescription',
            'hypothesisSection', 'experimentalResults', 'discussion', 'criticEvaluation',
            'conclusion', 'limitations',
          ],
        };
      }

      const llm = await callConfiguredLLM(provider, sysPrompt, userPrompt, schema);
      const output = llm.data || buildOfflineAgentOutput(agentId, context);

      return res.json({
        agentId,
        output,
        providerUsed: llm.providerUsed,
        fallbackNotice: llm.fallbackNotice,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Agent execution error',
      });
    }
  });

  // Mount Vite middlewares in dev OR static dist in prod
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ResearchFlow AI server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
