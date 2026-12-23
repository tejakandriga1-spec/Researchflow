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
const GEMINI_MODEL_CHAIN = [
  process.env.GEMINI_MODEL || 'gemini-helium',
  'gemini-3.5-flash-lite',
] as const;
const modelCooldownUntil = new Map<string, number>();
const modelCooldownReason = new Map<string, string>();

function isQuotaOrRateLimitError(msg: string): boolean {
  return /\b429\b|rate[\s_-]?limit|resource_exhausted|quota|too many requests/i.test(msg);
}

function parseRetryDelayMs(msg: string): number {
  const retryMatch = msg.match(/retry\s+in\s+((?:\d+h)?(?:\d+m)?(?:\d+(?:\.\d+)?s)?)/i)
    || msg.match(/retrydelay["']?\s*[:=]\s*["']?((?:\d+h)?(?:\d+m)?(?:\d+(?:\.\d+)?s)?)/i);
  if (retryMatch && retryMatch[1]) {
    const raw = retryMatch[1];
    const h = Number(raw.match(/(\d+)h/i)?.[1] || 0);
    const m = Number(raw.match(/(\d+)m/i)?.[1] || 0);
    const s = Number(raw.match(/(\d+(?:\.\d+)?)s/i)?.[1] || 0);
    const totalMs = Math.round((h * 3600 + m * 60 + s) * 1000);
    if (totalMs > 0) {
      return Math.min(24 * 60 * 60 * 1000, Math.max(30_000, totalMs));
    }
  }
  if (/per[\s_-]?day|daily/i.test(msg)) {
    return 60 * 60 * 1000;
  }
  return 2 * 60 * 1000;
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function getModelRemainingCooldownMs(model: string): number {
  const until = modelCooldownUntil.get(model) || 0;
  const remaining = until - Date.now();
  if (remaining <= 0) {
    modelCooldownUntil.delete(model);
    modelCooldownReason.delete(model);
    return 0;
  }
  return remaining;
}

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
  source: 'OpenAlex' | 'Crossref' | 'Semantic Scholar' | 'Europe PMC';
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

async function fetchWithRetry(url: string, opts: RequestInit = {}, ms = 8500): Promise<Response> {
  const first = await fetchWithTimeout(url, opts, ms);
  if (first.status !== 429 && first.status !== 503) return first;
  await new Promise((resolve) => setTimeout(resolve, 650));
  return fetchWithTimeout(url, opts, ms);
}

async function searchOpenAlex(query: string, limit = 8): Promise<RealPaper[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&sort=relevance_score:desc`;
  const res = await fetchWithRetry(url, {
    headers: {
      'User-Agent': 'ResearchFlowAI/1.0 (https://openalex.org)',
      Accept: 'application/json',
    },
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
      const doiClean = doiRaw ? doiRaw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim() : undefined;
      const abstract = reconstructOpenAlexAbstract(w.abstract_inverted_index as Record<string, number[]> | undefined);
      return {
        id: String(w.id || `oa-${idx}`),
        title: String(w.title).trim(),
        authors: authors.length ? authors : ['Not available'],
        year: typeof w.publication_year === 'number' ? w.publication_year : null,
        abstract: abstract || 'Not available',
        venue: primaryLoc?.source?.display_name || 'Not available',
        citationCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : 0,
        doi: doiClean,
        url: doiClean ? `https://doi.org/${doiClean}` : (primaryLoc?.landing_page_url || String(w.id || '')),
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
      const doiRaw = typeof item.DOI === 'string' ? item.DOI : undefined;
      const doiClean = doiRaw ? doiRaw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim() : undefined;
      const rawAbs = typeof item.abstract === 'string' ? item.abstract.replace(/<[^>]+>/g, '').trim() : '';
      return {
        id: doiClean ? `cr-${doiClean}` : `cr-${idx}`,
        title: String((item.title as string[])[0]).trim(),
        authors: authors.length ? authors : ['Not available'],
        year: typeof year === 'number' ? year : null,
        abstract: rawAbs ? rawAbs.slice(0, 750) : 'Not available',
        venue: container || 'Not available',
        citationCount: typeof item['is-referenced-by-count'] === 'number' ? item['is-referenced-by-count'] : 0,
        doi: doiClean,
        url: doiClean ? `https://doi.org/${doiClean}` : String(item.URL || ''),
        source: 'Crossref' as const,
      };
    });
}

async function searchSemanticScholar(query: string, limit = 5): Promise<RealPaper[]> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=title,authors,year,abstract,venue,citationCount,externalIds,url`;
  const res = await fetchWithRetry(url, {
    headers: { 'User-Agent': 'ResearchFlowAI/1.0', Accept: 'application/json' },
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
      const doiClean = extIds?.DOI ? extIds.DOI.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim() : undefined;
      return {
        id: String(p.paperId || `s2-${idx}`),
        title: String(p.title).trim(),
        authors: authors.length ? authors : ['Not available'],
        year: typeof p.year === 'number' ? p.year : null,
        abstract: typeof p.abstract === 'string' && p.abstract.trim() ? p.abstract.slice(0, 750) : 'Not available',
        venue: typeof p.venue === 'string' && p.venue.trim() ? p.venue : 'Not available',
        citationCount: typeof p.citationCount === 'number' ? p.citationCount : 0,
        doi: doiClean,
        url: typeof p.url === 'string' && p.url ? p.url : (doiClean ? `https://doi.org/${doiClean}` : ''),
        source: 'Semantic Scholar' as const,
      };
    });
}

async function searchEuropePMC(query: string, limit = 6): Promise<RealPaper[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&resultType=core&pageSize=${limit}&format=json`;
  const res = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json' },
  }, 8000);
  if (!res.ok) throw new Error(`Europe PMC returned HTTP ${res.status}`);
  const data = (await res.json()) as { resultList?: { result?: Array<Record<string, unknown>> } };
  const items = data.resultList?.result || [];
  return items
    .filter((item) => typeof item.title === 'string' && item.title.trim().length > 0)
    .map((item, idx) => {
      const authorString = typeof item.authorString === 'string' ? item.authorString : '';
      const authors = authorString
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean)
        .slice(0, 5);
      const yearNum = item.pubYear ? Number(item.pubYear) : NaN;
      const doiRaw = typeof item.doi === 'string' ? item.doi : undefined;
      const doiClean = doiRaw ? doiRaw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim() : undefined;
      const rawAbs = typeof item.abstractText === 'string' ? item.abstractText.replace(/<[^>]+>/g, '').trim() : '';
      const pmid = typeof item.pmid === 'string' ? item.pmid : undefined;
      const pmcid = typeof item.pmcid === 'string' ? item.pmcid : undefined;
      const fallbackUrl = pmcid
        ? `https://europepmc.org/article/PMC/${pmcid}`
        : pmid
          ? `https://europepmc.org/article/MED/${pmid}`
          : '';
      return {
        id: String(item.id || doiClean || `epmc-${idx}`),
        title: String(item.title).replace(/<[^>]+>/g, '').trim(),
        authors: authors.length ? authors : ['Not available'],
        year: Number.isFinite(yearNum) ? yearNum : null,
        abstract: rawAbs ? rawAbs.slice(0, 750) : 'Not available',
        venue: typeof item.journalTitle === 'string' && item.journalTitle.trim() ? item.journalTitle : 'Europe PMC',
        citationCount: typeof item.citedByCount === 'number' ? item.citedByCount : 0,
        doi: doiClean,
        url: doiClean ? `https://doi.org/${doiClean}` : fallbackUrl,
        source: 'Europe PMC' as const,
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
      providerUsed: 'Deterministic Analytical Engine',
    };
  }

  if (['openai', 'groq', 'anthropic'].includes(provider)) {
    try {
      const rawExt = await tryExternal();
      if (rawExt) {
        const parsed = safeJsonParse(rawExt);
        if (parsed) return { data: parsed, providerUsed: provider.toUpperCase() };
      }
    } catch (err) {
      console.warn(`[${provider.toUpperCase()}] Falling back to Gemini server engine:`, err instanceof Error ? err.message : err);
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      data: null,
      providerUsed: 'Deterministic Analytical Engine',
    };
  }

  for (let i = 0; i < GEMINI_MODEL_CHAIN.length; i++) {
    const model = GEMINI_MODEL_CHAIN[i];
    const remaining = getModelRemainingCooldownMs(model);
    if (remaining > 0) {
      continue;
    }

    try {
      const interaction = await ai.interactions.create({
        model,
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
          providerUsed: 'Deterministic Analytical Engine',
        };
      }
      return {
        data: parsed,
        providerUsed: i === 0 ? 'Gemini (Server)' : `Gemini (Server · ${model})`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isQuotaOrRateLimitError(msg)) {
        const retryMs = parseRetryDelayMs(msg);
        modelCooldownUntil.set(model, Date.now() + retryMs);
        modelCooldownReason.set(model, msg.slice(0, 180));
        console.warn(
          `[Gemini] Rate limit reached for ${model}; pausing requests for ~${formatDurationMs(retryMs)} and continuing workflow.`
        );
        continue;
      }
      console.warn(`[Gemini] Interaction warning on ${model}: ${msg.slice(0, 200)}`);
    }
  }

  return {
    data: null,
    providerUsed: 'Deterministic Analytical Engine',
  };
}

// --- Domain-Agnostic Helpers (self-contained for node/tsx compatibility) ---

const SERVER_STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'on', 'in', 'to', 'for', 'and', 'or', 'is', 'are', 'was', 'were',
  'by', 'with', 'from', 'at', 'as', 'into', 'across', 'between', 'among', 'how', 'does', 'do',
  'what', 'which', 'whether', 'study', 'analysis', 'evaluating', 'investigating', 'examining',
  'using', 'based', 'data', 'dataset', 'research', 'project', 'effect', 'effects', 'impact',
  'influence', 'role', 'relationship', 'association', 'correlation', 'difference', 'differences',
]);

const SERVER_ID_REGEX = /(?:^|[\s_-])(id|ids|uid|uuid|guid|roll[\s_-]?no|roll[\s_-]?num(?:ber)?|s[\s_-]?no|sr[\s_-]?no|serial(?:[\s_-]?no|[\s_-]?num(?:ber)?)?|index|idx|unnamed:\s*0|record[\s_-]?(?:id|no|num)|row[\s_-]?(?:id|no|num)|subject[\s_-]?(?:id|code|no)|participant[\s_-]?(?:id|code|no)|student[\s_-]?(?:id|code|no)|patient[\s_-]?(?:id|code|no)|user[\s_-]?(?:id|code)|employee[\s_-]?(?:id|code)|sample[\s_-]?(?:id|code)|station[\s_-]?(?:id|code)|trial[\s_-]?(?:id|code)|case[\s_-]?(?:id|no)|code)(?:$|[\s_-])/i;

const SERVER_CONCEPT_GROUPS: string[][] = [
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
  ['group', 'category', 'type', 'class', 'mode', 'method', 'treatment', 'region', 'department', 'gender', 'sex', 'diet'],
];

function isServerIdCol(col: string): boolean {
  const n = col.trim();
  if (!n) return true;
  if (/^id$/i.test(n) || /(_id|id$)/i.test(n)) return true;
  if (/^unnamed:\s*\d+$/i.test(n)) return true;
  return SERVER_ID_REGEX.test(n);
}

function extractScholarlyQuery(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !SERVER_STOP_WORDS.has(w));
  const unique: string[] = [];
  for (const w of cleaned) {
    if (!unique.includes(w)) unique.push(w);
  }
  return unique.slice(0, 8).join(' ') || raw.trim().slice(0, 80);
}

function serverStem(tok: string): string {
  if (tok.length <= 3) return tok;
  if (tok.endsWith('ies')) return `${tok.slice(0, -3)}y`;
  if (tok.endsWith('ing') && tok.length > 5) return tok.slice(0, -3);
  if (tok.endsWith('ed') && tok.length > 4) return tok.slice(0, -2);
  if (tok.endsWith('s') && !tok.endsWith('ss')) return tok.slice(0, -1);
  return tok;
}

function serverTokenize(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SERVER_STOP_WORDS.has(t));
}

function serverConceptScore(phraseTokens: string[], col: string): number {
  const colTokens = col
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && t !== 'out' && t !== 'of');
  let score = 0;
  for (const pt of phraseTokens) {
    const ps = serverStem(pt);
    for (const ct of colTokens) {
      const cs = serverStem(ct);
      if (pt === ct) score += 4;
      else if (ps === cs) score += 3;
      else if ((pt.length >= 4 && ct.includes(pt)) || (ct.length >= 4 && pt.includes(ct))) score += 2;
      else if (SERVER_CONCEPT_GROUPS.some((g) => g.includes(pt) && g.includes(ct))) score += 1.6;
    }
  }
  return score;
}

function inferVariablesServer(
  project: Record<string, string>,
  numericCols: string[],
  categoricalCols: string[],
  excludedIds: string[]
): { iv: string | null; dv: string | null; intent: string; reasoning: string } {
  const eligible = [...numericCols, ...categoricalCols].filter(
    (c) => !excludedIds.includes(c) && !isServerIdCol(c)
  );
  if (eligible.length < 2) {
    return {
      iv: eligible[0] || null,
      dv: null,
      intent: 'general',
      reasoning: 'Fewer than two non-identifier columns are available.',
    };
  }
  const text = `${project.researchQuestion || ''}. ${project.title || ''}`;
  let ivPhrase = '';
  let dvPhrase = '';
  let intent = 'general';

  const impactMatch = text.match(/(?:impact|effect|influence|role|consequence)\s+of\s+([^,.;?]+?)\s+(?:on|upon|in|for)\s+([^,.;?]+)/i);
  const diffMatch = text.match(/(?:difference|differences|comparison|compare|variation)\s+(?:in|of)\s+([^,.;?]+?)\s+(?:across|between|among|by)\s+([^,.;?]+)/i);
  const predictMatch = text.match(/(?:predict|forecast|estimate|model)\s+([^,.;?]+?)\s+(?:from|using|with|based on)\s+([^,.;?]+)/i);
  const relMatch = text.match(/(?:relationship|correlation|association|link)\s+between\s+([^,.;?]+?)\s+and\s+([^,.;?]+)/i);

  if (impactMatch) { ivPhrase = impactMatch[1]; dvPhrase = impactMatch[2]; intent = 'effect'; }
  else if (diffMatch) { dvPhrase = diffMatch[1]; ivPhrase = diffMatch[2]; intent = 'group_difference'; }
  else if (predictMatch) { dvPhrase = predictMatch[1]; ivPhrase = predictMatch[2]; intent = 'prediction'; }
  else if (relMatch) { ivPhrase = relMatch[1]; dvPhrase = relMatch[2]; intent = 'relationship'; }

  const best = (tokens: string[], pool: string[], exclude?: string) =>
    pool
      .filter((c) => c !== exclude)
      .map((c) => ({ col: c, score: serverConceptScore(tokens, c) }))
      .sort((a, b) => b.score - a.score)[0] || { col: pool[0], score: 0 };

  if (ivPhrase && dvPhrase) {
    const ivToks = serverTokenize(ivPhrase);
    const dvToks = serverTokenize(dvPhrase);
    const aIv = best(ivToks, eligible);
    const aDv = best(dvToks, eligible, aIv.col);
    const bDv = best(dvToks, eligible);
    const bIv = best(ivToks, eligible, bDv.col);
    const chosen = bIv.score + bDv.score > aIv.score + aDv.score
      ? { iv: bIv.col, dv: bDv.col, total: bIv.score + bDv.score }
      : { iv: aIv.col, dv: aDv.col, total: aIv.score + aDv.score };
    if (chosen.total > 0) {
      return {
        iv: chosen.iv,
        dv: chosen.dv,
        intent,
        reasoning: `Mapped research phrasing ("${ivPhrase.trim()}" → "${dvPhrase.trim()}") to non-identifier columns "${chosen.iv}" (IV) and "${chosen.dv}" (DV).`,
      };
    }
  }

  const allToks = serverTokenize(`${text} ${project.description || ''} ${project.objectives || ''}`);
  const ranked = eligible
    .map((c) => ({ col: c, score: serverConceptScore(allToks, c) }))
    .sort((a, b) => b.score - a.score);
  if (ranked[0].score > 0 && ranked.length >= 2) {
    const [r1, r2] = ranked;
    if (categoricalCols.includes(r2.col) && numericCols.includes(r1.col)) {
      return { iv: r2.col, dv: r1.col, intent: 'group_difference', reasoning: `Matched categorical IV "${r2.col}" and numeric DV "${r1.col}" from question keywords.` };
    }
    return { iv: r1.col, dv: r2.col, intent, reasoning: `Matched "${r1.col}" and "${r2.col}" from semantic overlap with the research question.` };
  }
  const dv = numericCols.find((c) => eligible.includes(c)) || eligible[eligible.length - 1];
  const iv = eligible.find((c) => c !== dv && categoricalCols.includes(c)) || eligible.find((c) => c !== dv) || eligible[0];
  return { iv, dv, intent, reasoning: `No strong lexical match; paired "${iv}" and "${dv}" excluding identifier columns.` };
}

interface NormalizedDataSummary {
  hasDataset: boolean;
  sourceType: string;
  fileName: string;
  rowCount: number;
  numericColumns: string[];
  categoricalColumns: string[];
  excludedIdentifierColumns: string[];
  constantColumns: string[];
  duplicateCount: number;
  totalMissingBefore: number;
  overview: string;
  suitabilityAssessment: string;
  columnStats: Array<Record<string, unknown>>;
}

function normalizeDataSummaryServer(raw: unknown): NormalizedDataSummary {
  if (!raw) {
    return {
      hasDataset: false,
      sourceType: 'none',
      fileName: 'Not available',
      rowCount: 0,
      numericColumns: [],
      categoricalColumns: [],
      excludedIdentifierColumns: [],
      constantColumns: [],
      duplicateCount: 0,
      totalMissingBefore: 0,
      overview: 'Not available — no dataset uploaded.',
      suitabilityAssessment: 'Not available',
      columnStats: [],
    };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const rowMatch = trimmed.match(/\b(\d+)\s+(?:valid\s+|cleaned\s+)?(?:records|rows)\b/i);
    const fileMatch = trimmed.match(/from\s+"([^"]+)"/i);
    const hasRows = rowMatch ? Number(rowMatch[1]) > 0 : !/no dataset uploaded|not available/i.test(trimmed);
    return {
      hasDataset: hasRows,
      sourceType: hasRows ? 'uploaded' : 'none',
      fileName: fileMatch?.[1] || (hasRows ? 'Dataset file' : 'Not available'),
      rowCount: rowMatch ? Number(rowMatch[1]) : 0,
      numericColumns: [],
      categoricalColumns: [],
      excludedIdentifierColumns: [],
      constantColumns: [],
      duplicateCount: 0,
      totalMissingBefore: 0,
      overview: trimmed || 'Not available',
      suitabilityAssessment: hasRows ? 'Dataset summary provided as text.' : 'Not available',
      columnStats: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const rowCount = Number(obj.rowCount || 0);
  const sourceType = String(obj.sourceType || (rowCount > 0 ? 'uploaded' : 'none'));
  const hasDataset = obj.hasDataset !== undefined ? Boolean(obj.hasDataset) : (sourceType !== 'none' && rowCount > 0);
  return {
    hasDataset,
    sourceType,
    fileName: typeof obj.fileName === 'string' && obj.fileName.trim() ? obj.fileName.trim() : (hasDataset ? 'Dataset file' : 'Not available'),
    rowCount,
    numericColumns: Array.isArray(obj.numericColumns) ? obj.numericColumns.map(String) : [],
    categoricalColumns: Array.isArray(obj.categoricalColumns) ? obj.categoricalColumns.map(String) : [],
    excludedIdentifierColumns: Array.isArray(obj.excludedIdentifierColumns) ? obj.excludedIdentifierColumns.map(String) : [],
    constantColumns: Array.isArray(obj.constantColumns) ? obj.constantColumns.map(String) : [],
    duplicateCount: Number(obj.duplicateCount || 0),
    totalMissingBefore: Number(obj.totalMissingBefore || 0),
    overview: typeof obj.overview === 'string' && obj.overview.trim()
      ? obj.overview.trim()
      : hasDataset
        ? `Processed ${rowCount} valid records.`
        : 'Not available — no dataset uploaded.',
    suitabilityAssessment: typeof obj.suitabilityAssessment === 'string' ? obj.suitabilityAssessment : 'Not available',
    columnStats: Array.isArray(obj.columnStats) ? (obj.columnStats as Array<Record<string, unknown>>) : [],
  };
}

// Deterministic scientific fallback builders (clearly labeled, never fabricate fake citations or fake p-values!)
function buildOfflineAgentOutput(agentId: string, ctx: Record<string, unknown>): Record<string, unknown> {
  const project = (ctx.project || {}) as Record<string, string>;
  const papers = (ctx.papers || []) as RealPaper[];
  const ds = normalizeDataSummaryServer(ctx.dataSummary);
  const hypotheses = (ctx.hypotheses || []) as Array<Record<string, unknown>>;
  const experiments = (ctx.experiments || []) as Array<Record<string, unknown>>;
  const criticCtx = (ctx.critic || null) as Record<string, unknown> | null;

  const title = project.title || 'Untitled Research Study';
  const domain = project.domain || 'Scientific Research';
  const question = project.researchQuestion || 'Not specified';
  const approach = project.researchApproach || 'Observational';
  const researchType = project.researchType || 'Quantitative';
  const isNonCausalDesign = /correlational|observational|descriptive|exploratory/i.test(approach);

  if (agentId === 'lead') {
    const inferred = ds.hasDataset
      ? inferVariablesServer(project, ds.numericColumns, ds.categoricalColumns, ds.excludedIdentifierColumns)
      : null;
    const varLine = inferred?.iv && inferred?.dv
      ? ` Expected primary variables: IV = "${inferred.iv}", DV = "${inferred.dv}".`
      : '';
    return {
      researchSummary: `Structured ${researchType} ${approach} study investigating "${title}" within ${domain}. Research question: ${question}.${varLine}`,
      refinedObjectives: (project.objectives || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6)
        .concat(
          project.objectives?.trim()
            ? []
            : [
                `Retrieve and synthesize real peer-reviewed literature relevant to "${question}".`,
                'Audit dataset quality, exclude identifier/constant columns, and assess suitability for the research question.',
                'Formulate falsifiable null (H0) and alternative (H1) hypotheses aligned with exact dataset columns.',
                'Execute appropriate inferential statistical tests at α = 0.05 without silent variable substitution.',
                'Audit assumptions, multiple testing, non-independent tests, and causal wording via Critic Agent before compiling the final report.',
              ]
        ),
      recommendedMethodology: `Apply a ${approach} ${researchType} methodology combining multi-API literature retrieval (OpenAlex, Crossref, Semantic Scholar), non-destructive exploratory data analysis, exact statistical hypothesis testing matched to variable types (with Holm-Bonferroni awareness), and independent Critic review.${isNonCausalDesign ? ' Because this design is non-experimental, findings must be interpreted as associative rather than causal.' : ''}`,
      researchPlan: [
        { phase: 'Phase 1', objective: `Retrieve peer-reviewed prior work for "${domain}"`, assignedAgent: 'Literature Agent', deliverable: 'Deduplicated bibliography & research gaps' },
        { phase: 'Phase 2', objective: 'Validate, clean, and profile empirical dataset (or report unavailability)', assignedAgent: 'Data Agent', deliverable: 'EDA diagnostics & suitability assessment' },
        { phase: 'Phase 3', objective: 'Map research question to testable H0/H1 hypotheses', assignedAgent: 'Hypothesis Agent', deliverable: 'Column-aligned hypothesis specifications' },
        { phase: 'Phase 4', objective: 'Run exact statistical tests on hypothesis-specified columns', assignedAgent: 'Experiment Agent', deliverable: 'Test statistics, p-values, CIs & charts' },
        { phase: 'Phase 5', objective: 'Independently audit consistency, pairings, and causal wording', assignedAgent: 'Critic Agent', deliverable: 'Quality gate & revision triggers' },
        { phase: 'Phase 6', objective: 'Compile validated scientific research report', assignedAgent: 'Report Agent', deliverable: 'PDF/DOCX exportable manuscript' },
      ],
      taskAssignments: [
        { agent: 'Literature Agent', task: `Search scholarly APIs using focused keywords for "${question}"`, dependsOn: ['Research Lead Agent'] },
        { agent: 'Data Agent', task: 'Audit dataset structure, exclude identifier columns, detect missing values/outliers', dependsOn: ['Research Lead Agent'] },
        { agent: 'Hypothesis Agent', task: 'Formulate testable H0/H1 hypotheses using exact non-ID dataset columns', dependsOn: ['Literature Agent', 'Data Agent'] },
        { agent: 'Experiment Agent', task: 'Execute exact inferential tests matching each hypothesis specification', dependsOn: ['Hypothesis Agent'] },
        { agent: 'Critic Agent', task: 'Verify p-values, variable alignment, multiple testing, and causal claims', dependsOn: ['Experiment Agent'] },
        { agent: 'Report Agent', task: 'Compile validated outputs without placeholders or fabricated claims', dependsOn: ['Critic Agent'] },
      ],
    };
  }

  if (agentId === 'literature') {
    const paperTitles = papers.map((p) => `"${p.title}" (${p.year ?? 'n.d.'})`).slice(0, 5);
    const validYears = papers.map((p) => p.year).filter((y): y is number => typeof y === 'number' && y > 1800);
    const yearSpan = validYears.length ? `${Math.min(...validYears)}–${Math.max(...validYears)}` : 'Not available';
    const venues = new Set(papers.map((p) => p.venue).filter((v) => v && v !== 'Not available'));
    const citCounts = papers.map((p) => p.citationCount || 0);
    return {
      literatureReview: papers.length
        ? `A total of ${papers.length} unique scholarly records were retrieved from academic indexes for "${title}". Representative works include ${paperTitles.join('; ')}. Metadata is synthesized strictly at the title/abstract level; fields absent from source APIs are labeled "Not available".`
        : 'Not available — no external peer-reviewed papers matched the query during live API retrieval.',
      commonFindings: papers.length
        ? [
            `Retrieved publications span ${venues.size || 'Not available'} distinct indexed venue(s) addressing "${domain}".`,
            `Publication years covered: ${yearSpan}.`,
            'Synthesized themes are restricted to available abstracts; full-text verification was not performed.',
          ]
        : ['Not available — no retrieved papers to synthesize cross-study findings.'],
      methodologyComparison: papers.length
        ? `Citation counts across retrieved works range from ${Math.min(...citCounts)} to ${Math.max(...citCounts)}. Detailed methodological appraisal requires full-text inspection beyond API abstract metadata.`
        : 'Not available — cannot compare methodologies without retrieved papers.',
      researchGaps: papers.length
        ? [
            'Abstract-level metadata often omits full statistical assumption diagnostics, exact sample sizes, and effect sizes.',
            `Further empirical replication directly addressing "${question.slice(0, 90)}" on independent datasets is warranted.`,
          ]
        : ['Not available — retrieve scholarly references before identifying literature gaps.'],
      limitationsOfExistingWork: [
        'API retrieval captures title, abstract, DOI, and citation metadata rather than full-text supplementary tables.',
        'Missing metadata fields are preserved transparently as "Not available".',
      ],
      paperSummaries: papers.map((p) => {
        const hasAbs = Boolean(p.abstract && p.abstract !== 'Not available');
        const sentences = hasAbs
          ? p.abstract.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20)
          : [];
        const objMatch = sentences.find((s) => /\b(aim|aims|aimed|objective|objectives|purpose|investigat|examin|evaluat|explor|assess|propos|study seeks|designed to|goal)\w*/i.test(s));
        const methodMatch = sentences.find((s) => s !== objMatch && /\b(method|approach|dataset|sample|survey|experiment|regression|model|algorithm|framework|analysis|trial|conducted|participants|questionnaire|statistical)\w*/i.test(s))
          || sentences.find((s) => /\b(method|approach|dataset|sample|survey|experiment|regression|model|algorithm|framework|analysis|trial|conducted|participants|questionnaire|statistical)\w*/i.test(s));
        const findingRe = /\b(result|finding|show|demonstrat|suggest|indicat|reveal|improv|significant|conclud|outperform|found that|observed)\w*/i;
        const findingMatch = sentences.find((s) => s !== methodMatch && s !== objMatch && findingRe.test(s))
          || sentences.find((s) => findingRe.test(s));
        return {
          id: p.id,
          summary: hasAbs
            ? `${p.abstract.slice(0, 260)}${p.abstract.length > 260 ? '...' : ''}`
            : 'Not available',
          objectives: objMatch || 'Not available in indexed abstract.',
          methodology: methodMatch || 'Not available in indexed abstract.',
          findings: findingMatch || 'Not available in indexed abstract.',
          relevance: `Retrieved for "${title}" (${domain}) matching keywords from the research question: "${question.slice(0, 120)}".`,
        };
      }),
    };
  }

  if (agentId === 'hypothesis') {
    if (!ds.hasDataset) {
      return {
        hypotheses: [
          {
            id: 'H1',
            title: 'Conceptual Research Hypothesis (Untested)',
            statement: `Conceptual inquiry for: ${question}`,
            nullHypothesis: 'H0: No statistically significant relationship or difference exists for the primary research variables.',
            alternativeHypothesis: 'H1: A statistically significant relationship or difference exists for the primary research variables.',
            independentVariable: 'Not available (no dataset uploaded)',
            dependentVariable: 'Not available (no dataset uploaded)',
            expectedRelationship: 'Cannot test without uploaded empirical dataset',
            recommendedTest: 'Pearson Correlation',
            reasoning: 'No dataset was uploaded; upload a CSV, TSV, XLSX, or XLS file to map exact columns and run statistical hypothesis testing.',
            testable: false,
            untestableReason: 'No empirical dataset uploaded.',
          },
        ],
        variableMappingNotes: 'Not available — no dataset uploaded, so variables could not be mapped to actual columns.',
      };
    }

    const constants = new Set(ds.constantColumns);
    const nums = ds.numericColumns.filter((c) => !ds.excludedIdentifierColumns.includes(c) && !isServerIdCol(c) && !constants.has(c));
    const cats = ds.categoricalColumns.filter((c) => !ds.excludedIdentifierColumns.includes(c) && !isServerIdCol(c) && !constants.has(c));
    const inferred = inferVariablesServer(project, nums, cats, ds.excludedIdentifierColumns);

    if (!inferred.iv || !inferred.dv) {
      return {
        hypotheses: [],
        variableMappingNotes: `Dataset "${ds.fileName}" does not contain at least two valid non-identifier, non-constant variables required for bivariate hypothesis testing.`,
      };
    }

    const iv = inferred.iv;
    const dv = inferred.dv;
    const ivIsNum = nums.includes(iv);
    const dvIsNum = nums.includes(dv);
    const ivIsCat = cats.includes(iv);
    const dvIsCat = cats.includes(dv);

    const list: Array<Record<string, unknown>> = [];
    if (ivIsNum && dvIsNum) {
      list.push({
        id: 'H1',
        title: `Linear Association Between ${iv} and ${dv}`,
        statement: `There is a statistically significant linear association between ${iv} and ${dv}.`,
        nullHypothesis: `H0: The population Pearson correlation ρ(${iv}, ${dv}) = 0.`,
        alternativeHypothesis: `H1: The population Pearson correlation ρ(${iv}, ${dv}) ≠ 0.`,
        independentVariable: iv,
        dependentVariable: dv,
        expectedRelationship: 'Statistically significant linear association (two-tailed, α = 0.05)',
        recommendedTest: 'Pearson Correlation',
        reasoning: inferred.reasoning,
        testable: true,
      });
      list.push({
        id: 'H2',
        title: `Linear Prediction of ${dv} from ${iv}`,
        statement: `${iv} accounts for statistically significant linear variance in ${dv}.`,
        nullHypothesis: `H0: OLS regression slope β = 0 (${iv} does not linearly predict ${dv}).`,
        alternativeHypothesis: `H1: OLS regression slope β ≠ 0 (${iv} linearly predicts ${dv}).`,
        independentVariable: iv,
        dependentVariable: dv,
        expectedRelationship: 'Non-zero OLS regression slope (same variable pair as H1; complementary, not independent evidence)',
        recommendedTest: 'Linear Regression',
        reasoning: `Quantifies slope (β), intercept, standard error, 95% CI, and R² for "${dv}" modeled on "${iv}".`,
        testable: true,
      });
    } else if (ivIsCat && dvIsNum) {
      const statMeta = ds.columnStats.find((s) => s.name === iv);
      const uniqueCount = Number(statMeta?.uniqueCount || 3);
      const testType = uniqueCount === 2 ? 'Independent T-test' : 'ANOVA';
      list.push({
        id: 'H1',
        title: `Group Difference in ${dv} Across ${iv}`,
        statement: `Mean values of ${dv} differ significantly across levels of ${iv}.`,
        nullHypothesis: `H0: Population means of ${dv} are equal across all groups of ${iv}.`,
        alternativeHypothesis: `H1: At least one group of ${iv} differs in mean ${dv}.`,
        independentVariable: iv,
        dependentVariable: dv,
        expectedRelationship: 'Significant between-group mean difference',
        recommendedTest: testType,
        reasoning: `${inferred.reasoning} Selected ${testType} based on ${uniqueCount} observed level(s) in "${iv}".`,
        testable: true,
      });
    } else if (ivIsCat && dvIsCat) {
      list.push({
        id: 'H1',
        title: `Association Between ${iv} and ${dv}`,
        statement: `The distributions of ${iv} and ${dv} are not statistically independent.`,
        nullHypothesis: `H0: ${iv} and ${dv} are statistically independent.`,
        alternativeHypothesis: `H1: ${iv} and ${dv} are statistically associated.`,
        independentVariable: iv,
        dependentVariable: dv,
        expectedRelationship: 'Significant categorical dependence',
        recommendedTest: 'Chi-square Test',
        reasoning: inferred.reasoning,
        testable: true,
      });
    } else {
      list.push({
        id: 'H1',
        title: `Group Difference in ${iv} Across ${dv}`,
        statement: `Mean values of ${iv} differ significantly across levels of ${dv}.`,
        nullHypothesis: `H0: Population means of ${iv} are equal across groups of ${dv}.`,
        alternativeHypothesis: `H1: At least one group of ${dv} differs in mean ${iv}.`,
        independentVariable: dv,
        dependentVariable: iv,
        expectedRelationship: 'Significant between-group mean difference',
        recommendedTest: 'ANOVA',
        reasoning: `${inferred.reasoning} Ordered categorical grouping column "${dv}" as X and numeric outcome "${iv}" as Y.`,
        testable: true,
      });
    }

    return {
      hypotheses: list,
      variableMappingNotes: `Mapped hypotheses strictly to non-identifier analytical columns from "${ds.fileName}" (${nums.length} numeric, ${cats.length} categorical${ds.excludedIdentifierColumns.length ? `; excluded ID columns: ${ds.excludedIdentifierColumns.join(', ')}` : ''}). ${inferred.reasoning}`,
    };
  }

  if (agentId === 'critic') {
    const issues: Array<{ severity: 'High' | 'Medium' | 'Low'; area: string; issue: string; targetAgent: string }> = [];
    const validationChecks: Array<{ check: string; passed: boolean; note: string }> = [];
    const revisionInstructions: string[] = [];

    // 1. Literature grounding
    const litOk = papers.length > 0;
    validationChecks.push({
      check: 'Literature Retrieval',
      passed: litOk,
      note: litOk ? `${papers.length} deduplicated scholarly paper(s) retrieved.` : 'No external scholarly references retrieved.',
    });
    if (!litOk) {
      issues.push({ severity: 'High', area: 'Literature', issue: 'No real scholarly papers were retrieved. Literature gap analysis lacks external grounding.', targetAgent: 'literature' });
      revisionInstructions.push('Retry Literature Agent with broader core topic keywords.');
    }

    // 2. Dataset availability & provenance
    validationChecks.push({
      check: 'Dataset Availability & Suitability',
      passed: ds.hasDataset && ds.rowCount > 0,
      note: ds.hasDataset ? `Using "${ds.fileName}" (n = ${ds.rowCount}, ${ds.sourceType}).` : 'No empirical dataset uploaded.',
    });
    if (!ds.hasDataset) {
      issues.push({ severity: 'Medium', area: 'Dataset', issue: 'No empirical dataset was uploaded; statistical hypothesis testing could not be executed.', targetAgent: 'data' });
    } else if (ds.sourceType === 'synthetic_sample') {
      issues.push({ severity: 'Medium', area: 'Dataset Provenance', issue: 'Analysis used a generated sample dataset rather than uploaded empirical records.', targetAgent: 'data' });
    } else if (ds.rowCount < 30) {
      issues.push({ severity: 'Medium', area: 'Statistical Power', issue: `Small sample size (n = ${ds.rowCount}) increases Type II error risk and limits parametric normality assumptions.`, targetAgent: 'experiment' });
    }

    // 3. Identifier exclusion check
    const idLeak = hypotheses.some((h) => {
      const iv = String(h.independentVariable || '');
      const dv = String(h.dependentVariable || '');
      return ds.excludedIdentifierColumns.includes(iv) || ds.excludedIdentifierColumns.includes(dv);
    });
    validationChecks.push({
      check: 'Identifier Column Exclusion',
      passed: !idLeak,
      note: idLeak
        ? 'One or more hypotheses referenced an excluded identifier/serial column.'
        : ds.excludedIdentifierColumns.length > 0
          ? `Verified exclusion of identifier column(s): ${ds.excludedIdentifierColumns.join(', ')}.`
          : 'No identifier columns used in hypotheses.',
    });
    if (idLeak) {
      issues.push({ severity: 'High', area: 'Hypothesis Variables', issue: 'Hypothesis referenced an identifier/serial column instead of analytical variables.', targetAgent: 'hypothesis' });
      revisionInstructions.push('Regenerate hypotheses excluding all identifier/serial/index columns.');
    }

    // 4. Exact Hypothesis <-> Experiment alignment & p-value <-> decision check
    let varMismatch = false;
    let pMismatch = false;
    const hypMap = new Map(hypotheses.map((h) => [String(h.id || ''), h]));
    for (const e of experiments) {
      if (e.decision === 'Test Unsuitable') continue;
      const h = hypMap.get(String(e.hypothesisId || ''));
      const vars = (e.variablesUsed || {}) as { x?: string; y?: string };
      if (h) {
        const hIv = String(h.independentVariable || '').trim().toLowerCase();
        const hDv = String(h.dependentVariable || '').trim().toLowerCase();
        const eX = String(vars.x || '').trim().toLowerCase();
        const eY = String(vars.y || '').trim().toLowerCase();
        const aligned = (eX === hIv && eY === hDv) || (eX === hDv && eY === hIv);
        if (!aligned) varMismatch = true;
      }
      const pVal = Number(e.pValue);
      const alpha = Number(e.alpha || 0.05);
      const expectedDecision = pVal < alpha ? 'Reject H0' : 'Fail to Reject H0';
      if (String(e.decision) !== expectedDecision || Boolean(e.isSignificant) !== (pVal < alpha)) {
        pMismatch = true;
      }
    }
    validationChecks.push({
      check: 'Hypothesis-Experiment Variable Match',
      passed: !varMismatch,
      note: varMismatch ? 'Variable mismatch detected between hypothesis and executed test.' : 'All executed tests match their hypothesis variables.',
    });
    validationChecks.push({
      check: 'p-Value & Decision Consistency',
      passed: !pMismatch,
      note: pMismatch ? 'Inconsistency detected between p-value and H0 reject/fail decision.' : 'All p-values align accurately with α = 0.05 decisions.',
    });
    if (varMismatch) {
      issues.push({ severity: 'High', area: 'Experiment Alignment', issue: 'One or more experiment tests used variables differing from the assigned hypothesis.', targetAgent: 'experiment' });
      revisionInstructions.push('Re-run Experiment Agent strictly using each hypothesis independent/dependent column.');
    }
    if (pMismatch) {
      issues.push({ severity: 'High', area: 'Decision Consistency', issue: 'One or more statistical decisions contradict p < 0.05 threshold.', targetAgent: 'experiment' });
    }

    // 5. Unsuitable tests
    const unsuitable = experiments.filter((e) => e.decision === 'Test Unsuitable');
    if (unsuitable.length > 0 && ds.hasDataset) {
      issues.push({ severity: 'High', area: 'Test Suitability', issue: `${unsuitable.length} statistical test(s) were unsuitable for the specified column types or sample sizes.`, targetAgent: 'hypothesis' });
      revisionInstructions.push('Align hypothesis test types with actual numeric/categorical variable types.');
    }

    // 6. Non-independent evidence & Multiple Testing (Holm-Bonferroni)
    const testable = experiments.filter((e) => e.decision !== 'Test Unsuitable');
    const pairKeys = new Set<string>();
    const sigPairKeys = new Set<string>();
    let hasPairedCorrReg = false;
    for (const e of testable) {
      const vars = (e.variablesUsed || {}) as { x?: string; y?: string };
      const key = String(e.evidencePairKey || [vars.x || '', vars.y || ''].sort().join('||'));
      if (pairKeys.has(key)) hasPairedCorrReg = true;
      pairKeys.add(key);
      if (e.isSignificant) sigPairKeys.add(key);
    }
    const sigTestsCount = testable.filter((e) => e.isSignificant).length;
    const indepCount = pairKeys.size;
    const sigIndepCount = sigPairKeys.size;

    if (hasPairedCorrReg) {
      issues.push({
        severity: 'Low',
        area: 'Non-Independent Evidence',
        issue: `Multiple tests (e.g., Pearson Correlation and Simple Linear Regression) evaluate the same variable pair; they represent complementary summaries of 1 independent evidence family (not ${testable.length} independent confirmations).`,
        targetAgent: 'experiment',
      });
    }
    const multipleTestingSummary = indepCount <= 1
      ? `${testable.length} test(s) executed over ${indepCount} independent variable pair (${sigIndepCount}/${indepCount || 0} significant at α = 0.05).`
      : `Holm-Bonferroni adjustment tracks m = ${indepCount} independent variable-pair families (${sigTestsCount}/${testable.length} raw tests significant; ${sigIndepCount}/${indepCount} unique families unadjusted significant).`;

    if (isNonCausalDesign) {
      validationChecks.push({
        check: 'Non-Causal Interpretation Guard',
        passed: true,
        note: `${approach} design: associations cannot establish causation.`,
      });
    }

    const hasHigh = issues.some((i) => i.severity === 'High');
    const reviewStatus = hasHigh ? 'Needs Revision' : issues.length > 0 ? 'Approved with Limitations' : 'Approved';
    return {
      reviewStatus,
      qualitySummary: `Evaluated ${papers.length} scholarly reference(s), dataset "${ds.fileName}" (n = ${ds.rowCount}), ${hypotheses.length} hypothesis/hypotheses, and ${testable.length} testable statistical result(s) across ${indepCount} independent variable pair(s).`,
      dataQualityEvaluation: ds.overview,
      methodologyEvaluation: `Research design (${researchType} / ${approach}) ${isNonCausalDesign ? 'supports associative/descriptive inference only; causal claims are disallowed without experimental control.' : 'supports inferential hypothesis testing pending assumption checks.'}`,
      statisticalValidation: testable.length
        ? `${sigTestsCount}/${testable.length} executed test(s) (${sigIndepCount}/${indepCount} independent variable pair(s)) rejected H0 at α = 0.05. ${multipleTestingSummary}`
        : 'No testable empirical statistical experiments executed.',
      identifiedIssues: issues.length > 0 ? issues : [{ severity: 'Low', area: 'General Rigor', issue: 'No critical inconsistencies detected; inspect residual plots and assumptions manually before publication.', targetAgent: 'experiment' }],
      limitations: [
        'Literature review reflects API-indexed title/abstract metadata rather than full-text PDFs.',
        ...(isNonCausalDesign ? ['Observational/correlational study designs cannot establish causal mechanisms.'] : []),
        'Formal normality (Shapiro-Wilk) and homoscedasticity residual checks should supplement automated summary tests.',
      ],
      improvementSuggestions: [
        'Report effect sizes and 95% confidence intervals alongside p-values.',
        ...(ds.hasDataset ? ['Replicate findings on a larger independent sample and consider confounding covariates.'] : ['Upload a CSV, TSV, XLSX, or XLS empirical dataset to enable real hypothesis testing.']),
      ],
      unverifiableClaims: [
        'Causal mechanisms cannot be established solely from observational correlation or simple linear regression.',
      ],
      revisionTargets: hasHigh ? [...new Set(issues.filter((i) => i.severity === 'High').map((i) => i.targetAgent))] : [],
      revisionInstructions,
      multipleTestingSummary,
      independentTestsCount: indepCount,
      significantTestsCount: sigTestsCount,
      significantIndependentCount: sigIndepCount,
      validationChecks,
    };
  }

  // Final Report deterministic grounded builder
  const testableExp = experiments.filter((e) => e.decision !== 'Test Unsuitable');
  const sigCount = testableExp.filter((e) => e.isSignificant).length;
  const indepPairs = new Set(testableExp.map((e) => String(e.evidencePairKey || e.id)));
  const sigIndepPairs = new Set(testableExp.filter((e) => e.isSignificant).map((e) => String(e.evidencePairKey || e.id)));
  const datasetFact = ds.hasDataset && ds.rowCount > 0
    ? `File: "${ds.fileName}" (${ds.sourceType === 'synthetic_sample' ? 'Synthetic demonstration sample' : 'User-uploaded dataset'}). Records analyzed: ${ds.rowCount}. ${ds.overview}${ds.excludedIdentifierColumns.length ? ` Excluded identifier column(s): ${ds.excludedIdentifierColumns.join(', ')}.` : ''}${ds.suitabilityAssessment && ds.suitabilityAssessment !== 'Not available' ? ` Suitability: ${ds.suitabilityAssessment}` : ''}`
    : 'Not available — no empirical dataset was uploaded for this project, so no empirical cleaning or statistical testing was executed.';

  const expText = testableExp.length
    ? testableExp.map((e) => {
        const vars = (e.variablesUsed || {}) as { x?: string; y?: string };
        const details = (e.details || {}) as Record<string, unknown>;
        const detailStr = Object.entries(details).map(([k, v]) => `${k} = ${v}`).join(', ');
        const holmStr = typeof e.adjustedPValueHolm === 'number' ? `; Holm-adjusted p = ${e.adjustedPValueHolm} (${e.adjustedDecisionHolm || e.decision})` : '';
        const pairStr = Array.isArray(e.nonIndependentWith) && e.nonIndependentWith.length > 0
          ? ` [Note: shares the same variable pair with ${e.nonIndependentWith.join(', ')}; not independent confirmation.]`
          : '';
        return `${e.hypothesisId} — ${e.testType} (${vars.x || 'X'} vs. ${vars.y || 'Y'}): ${e.statisticName} = ${e.testStatistic}, p = ${e.pValue}, n = ${e.sampleSize} → ${e.decision}${holmStr}.${detailStr ? ` Details: ${detailStr}.` : ''} ${e.interpretation || ''}${pairStr}`;
      }).join('\n\n')
    : experiments.length > 0
      ? experiments.map((e) => `${e.hypothesisId} — ${e.testType}: Test Unsuitable. ${e.unsuitableReason || e.interpretation || ''}`).join('\n\n')
      : 'Not available — no statistical experiments were executed because no suitable empirical dataset was available.';

  const criticText = criticCtx
    ? `Review Status: ${String(criticCtx.reviewStatus || 'Not available')}. ${String(criticCtx.qualitySummary || '')} ${String(criticCtx.statisticalValidation || '')}`.trim()
    : 'Not available — Critic evaluation was not attached to this report request.';

  const conclusionText = testableExp.length
    ? `This ${researchType} ${approach} study analyzed "${ds.fileName}" (n = ${ds.rowCount}) using ${testableExp.length} statistical test(s) spanning ${indepPairs.size} independent variable pair(s). ${sigCount}/${testableExp.length} executed test(s) (${sigIndepPairs.size}/${indepPairs.size} independent pair(s)) rejected H0 at α = 0.05.${isNonCausalDesign ? ' Because the study design is observational/correlational, these findings describe statistical association rather than causation and cannot prove causal impact.' : ''}`
    : `ResearchFlow AI completed the workflow for "${title}". Empirical conclusions are Not available because no suitable dataset was uploaded for statistical testing.`;

  return {
    title,
    abstract: `This scientific report examines "${title}" (${domain}) using a ${researchType} ${approach} design orchestrated by seven specialized ResearchFlow AI agents. ${papers.length} deduplicated scholarly reference(s) were retrieved via academic APIs. ${ds.hasDataset && ds.rowCount > 0 ? `${testableExp.length} inferential statistical test(s) (${indepPairs.size} independent variable pair(s)) were executed on ${ds.rowCount} cleaned records from "${ds.fileName}" (${sigCount}/${testableExp.length} rejecting H0 at α = 0.05).` : 'No empirical dataset was uploaded, so statistical tests are marked Not available.'}`,
    introduction: `Scientific inquiry requires coherent integration of literature discovery, data auditing, hypothesis specification, statistical computation, peer review, and reporting. This study applies a coordinated multi-agent workflow to investigate: ${question}`,
    problemStatement: question,
    researchObjectives: project.objectives?.trim() || '1. Synthesize real peer-reviewed literature.\n2. Audit dataset quality and exclude non-analytical identifiers.\n3. Formulate and test grounded H0/H1 hypotheses.\n4. Validate consistency and rigor via Critic audit.',
    literatureReview: papers.length
      ? papers.map((p, i) => `[${i + 1}] ${p.title} (${p.year ?? 'n.d.'}), ${p.venue} — Citations: ${p.citationCount}${p.doi ? `, DOI: ${p.doi}` : ''}. ${p.abstract !== 'Not available' ? p.abstract.slice(0, 220) : 'Abstract: Not available.'}`).join('\n\n')
      : 'Not available — no external scholarly references were retrieved during this workflow run.',
    researchGap: papers.length
      ? 'Abstract-level literature highlights ongoing gaps in transparent assumption diagnostics, reproducible effect-size reporting, and direct empirical linkage to open datasets.'
      : 'Not available — insufficient retrieved literature to assess research gaps.',
    researchMethodology: `Design: ${researchType} · Approach: ${approach}. Literature retrieved via OpenAlex, Crossref, and Semantic Scholar APIs with DOI and normalized-title deduplication. Data audited non-destructively (duplicate removal, identifier/serial exclusion, constant-column check, IQR outlier detection, median/mode imputation on an isolated copy). Inferential tests computed with exact Student-t, F, and Chi-square CDF evaluations at α = 0.05.${isNonCausalDesign ? ' Interpretation is restricted to non-causal association.' : ''}`,
    datasetDescription: datasetFact,
    hypothesisSection: hypotheses.length
      ? hypotheses.map((h) => `${h.id}: ${h.statement}\nVariables: IV = ${h.independentVariable}, DV = ${h.dependentVariable}\nH0: ${h.nullHypothesis}\nH1: ${h.alternativeHypothesis}\nRecommended Test: ${h.recommendedTest}${h.testable === false ? ` [Untestable: ${h.untestableReason || 'Not available'}]` : ''}`).join('\n\n')
      : 'Not available — no hypotheses were generated.',
    experimentalResults: expText,
    discussion: testableExp.length
      ? `Across ${testableExp.length} executed statistical test(s) covering ${indepPairs.size} independent variable pair(s), ${sigCount} test(s) (${sigIndepPairs.size} independent pair(s)) yielded p < 0.05 on "${ds.fileName}" (n = ${ds.rowCount}).${isNonCausalDesign ? ' These observational/correlational findings do not establish causation; confounding variables and sampling limitations must be considered.' : ''} Results should be evaluated alongside effect sizes, confidence intervals, and dataset provenance.`
      : 'Not available — empirical discussion requires completed statistical experiments on an uploaded dataset.',
    criticEvaluation: criticText,
    conclusion: conclusionText,
    limitations: `Live literature synthesis reflects indexed metadata/abstracts rather than full-text PDFs. ${isNonCausalDesign ? 'Observational/correlational design cannot establish causal direction. ' : ''}${ds.hasDataset ? `Empirical conclusions are bounded by sample size (n = ${ds.rowCount}) and data-collection representativeness of "${ds.fileName}".` : 'No dataset was uploaded during this run.'}`,
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // 1. Health & capability check (never exposes actual API keys)
  app.get('/api/health', (_req, res) => {
    const availableModel = GEMINI_MODEL_CHAIN.find((m) => getModelRemainingCooldownMs(m) === 0) || null;
    res.json({
      status: 'ok',
      providers: {
        gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        openai: Boolean(process.env.OPENAI_API_KEY),
        groq: Boolean(process.env.GROQ_API_KEY),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
        offline: true,
      },
      geminiActiveModel: availableModel,
      geminiCooldownActive: availableModel === null,
      literatureApis: ['OpenAlex', 'Crossref', 'Semantic Scholar', 'Europe PMC'],
    });
  });

  // 2. Real scientific paper retrieval endpoint
  app.post('/api/literature/search', async (req, res) => {
    try {
      const rawQuery = String(req.body?.query || '').trim();
      const limit = Math.min(12, Math.max(3, Number(req.body?.limit || 8)));
      if (rawQuery.length < 3) {
        return res.status(400).json({ error: 'Search query must be at least 3 characters.' });
      }
      const query = extractScholarlyQuery(rawQuery);

      const sourcesQueried: string[] = [];
      const sourceErrors: string[] = [];
      const collected: RealPaper[] = [];

      const [oaRes, crRes, s2Res, epmcRes] = await Promise.allSettled([
        searchOpenAlex(query, limit),
        searchCrossref(query, Math.min(6, limit)),
        searchSemanticScholar(query, Math.min(5, limit)),
        searchEuropePMC(query, Math.min(6, limit)),
      ]);

      sourcesQueried.push('OpenAlex', 'Crossref', 'Semantic Scholar', 'Europe PMC');
      if (oaRes.status === 'fulfilled') collected.push(...oaRes.value);
      else sourceErrors.push(`OpenAlex: ${oaRes.reason instanceof Error ? oaRes.reason.message : 'unavailable'}`);

      if (crRes.status === 'fulfilled') collected.push(...crRes.value);
      else sourceErrors.push(`Crossref: ${crRes.reason instanceof Error ? crRes.reason.message : 'unavailable'}`);

      if (s2Res.status === 'fulfilled') collected.push(...s2Res.value);
      else sourceErrors.push(`Semantic Scholar: ${s2Res.reason instanceof Error ? s2Res.reason.message : 'rate-limited'}`);

      if (epmcRes.status === 'fulfilled') collected.push(...epmcRes.value);
      else sourceErrors.push(`Europe PMC: ${epmcRes.reason instanceof Error ? epmcRes.reason.message : 'unavailable'}`);

      // Deduplicate by BOTH normalized DOI and normalized title, merging richer metadata
      const byDoi = new Map<string, RealPaper>();
      const byTitle = new Map<string, RealPaper>();
      const papers: RealPaper[] = [];

      const mergePaper = (existing: RealPaper, incoming: RealPaper) => {
        if ((!existing.doi || existing.doi === '') && incoming.doi) existing.doi = incoming.doi;
        if ((!existing.abstract || existing.abstract === 'Not available') && incoming.abstract && incoming.abstract !== 'Not available') {
          existing.abstract = incoming.abstract;
        }
        if ((!existing.venue || existing.venue === 'Not available') && incoming.venue && incoming.venue !== 'Not available') {
          existing.venue = incoming.venue;
        }
        if (existing.authors.length === 1 && existing.authors[0] === 'Not available' && incoming.authors[0] !== 'Not available') {
          existing.authors = incoming.authors;
        }
        if ((incoming.citationCount || 0) > (existing.citationCount || 0)) {
          existing.citationCount = incoming.citationCount;
        }
      };

      for (const p of collected) {
        const doiKey = p.doi ? p.doi.toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '').trim() : '';
        const titleKey = p.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 72);
        if (!titleKey && !doiKey) continue;

        const existingByDoi = doiKey ? byDoi.get(doiKey) : undefined;
        const existingByTitle = titleKey ? byTitle.get(titleKey) : undefined;
        const existing = existingByDoi || existingByTitle;
        if (existing) {
          mergePaper(existing, p);
          if (doiKey && !byDoi.has(doiKey)) byDoi.set(doiKey, existing);
          if (titleKey && !byTitle.has(titleKey)) byTitle.set(titleKey, existing);
          continue;
        }
        papers.push(p);
        if (doiKey) byDoi.set(doiKey, p);
        if (titleKey) byTitle.set(titleKey, p);
      }

      papers.sort((a, b) => (b.citationCount || 0) - (a.citationCount || 0));

      return res.json({
        queryUsed: query,
        papers: papers.slice(0, 12),
        sourcesQueried,
        sourceErrors: papers.length === 0 ? sourceErrors : [],
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Literature retrieval error',
      });
    }
  });

  // 2b. Legal, openly-licensed, topic-verified scientific images & diagrams via Wikimedia Commons API
  app.post('/api/literature/images', async (req, res) => {
    try {
      const papers = Array.isArray(req.body?.papers)
        ? (req.body.papers as Array<{ id?: string; title?: string }>).slice(0, 12)
        : [];
      const fallbackQuery = String(req.body?.query || '').trim();
      type FigureCandidate = {
        url: string;
        thumbUrl: string;
        caption: string;
        attribution: string;
        license: string;
        sourceUrl: string;
        sourceName: 'Wikimedia Commons';
        title: string;
        score: number;
      };
      const figuresByPaperId: Record<string, Omit<FigureCandidate, 'score'> | null> = {};

      const usedUrls = new Set<string>();
      const stripHtml = (val: unknown) =>
        String(val || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

      const BLOCKED_TERMS = /\b(logo|icon|flag|coat of arms|emblem|seal|stamp|signature|portrait|headshot|painting|statue|building|campus|university of|book cover|poster|screenshot|banner|button|arrow|stub|koala|homeless|fetti|girl|menstrual|zygote|solar cycle|mass incidents|factorial|mieszka|std cases|copyright consent|wiki)\b/i;
      const SCIENTIFIC_BONUS = /\b(diagram|chart|graph|plot|cycle|stage|model|network|distribution|curve|map|owid|cdc|nih|nasa|who|pathway|structure|spectrum|heatmap|histogram|schema|process|architecture|data|trend|rate|by age)\b/i;
      const GENERIC_TOKENS = new Set([
        'study', 'studies', 'effect', 'effects', 'impact', 'relationship', 'between', 'among',
        'analysis', 'evaluating', 'university', 'college', 'student', 'students', 'academic',
        'performance', 'score', 'scores', 'night', 'before', 'after', 'using', 'based', 'role',
        'association', 'correlation', 'method', 'methods', 'model', 'models', 'approach',
        'framework', 'system', 'systems', 'research', 'review', 'survey', 'factors', 'levels',
        'high', 'low', 'new', 'novel', 'case', 'cases', 'data', 'results', 'evidence',
      ]);

      const extractMatchTokens = (raw: string): string[] => {
        const cleaned = extractScholarlyQuery(raw);
        const tokens = cleaned
          .split(/\s+/)
          .map((t) => t.toLowerCase().trim())
          .filter((t) => t.length >= 3 && !GENERIC_TOKENS.has(t));
        const unique: string[] = [];
        for (const t of tokens) {
          if (!unique.includes(t)) unique.push(t);
        }
        return unique;
      };

      const scoreCandidate = (fileTitle: string, desc: string, matchTokens: string[]): number => {
        if (!matchTokens.length) return 0;
        const hay = `${fileTitle} ${desc}`.toLowerCase();
        if (BLOCKED_TERMS.test(fileTitle) || BLOCKED_TERMS.test(desc.slice(0, 140))) return -1;
        let matched = 0;
        for (const tok of matchTokens) {
          const stem = serverStem(tok);
          if (hay.includes(tok) || (stem.length >= 4 && hay.includes(stem))) {
            matched++;
          }
        }
        if (matched === 0) return -1;
        let score = matched * 3;
        if (SCIENTIFIC_BONUS.test(fileTitle)) score += 3;
        else if (SCIENTIFIC_BONUS.test(desc.slice(0, 180))) score += 1.5;
        return score;
      };

      const mapPagesToCandidates = (
        pages: Array<{
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            width?: number;
            height?: number;
            extmetadata?: Record<string, { value?: string }>;
          }>;
        }>,
        matchTokens: string[]
      ): FigureCandidate[] => {
        const out: FigureCandidate[] = [];
        for (const page of pages) {
          const info = page.imageinfo?.[0];
          if (!info) continue;
          const mime = String(info.mime || '');
          if (!['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'].includes(mime)) continue;
          const w = Number(info.width || 0);
          const h = Number(info.height || 0);
          if (mime !== 'image/svg+xml' && (w < 300 || h < 180)) continue;
          const fileTitle = String(page.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '');
          const descRaw = stripHtml(info.extmetadata?.ImageDescription?.value);
          const score = scoreCandidate(fileTitle, descRaw, matchTokens);
          if (score <= 0) continue;
          const url = String(info.url || '');
          const thumbUrl = String(info.thumburl || info.url || '');
          const sourceUrl = String(info.descriptionurl || '');
          if (!thumbUrl.startsWith('https://') || !sourceUrl.startsWith('https://')) continue;
          const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Commons License';
          const attribution = stripHtml(info.extmetadata?.Artist?.value) || stripHtml(info.extmetadata?.Credit?.value) || 'Wikimedia Commons Contributor';
          out.push({
            url,
            thumbUrl,
            title: fileTitle.slice(0, 120),
            caption: (descRaw || fileTitle).slice(0, 180),
            attribution: attribution.slice(0, 100),
            license: license.slice(0, 60),
            sourceUrl,
            sourceName: 'Wikimedia Commons',
            score,
          });
        }
        return out.sort((a, b) => b.score - a.score);
      };

      const fetchCommonsSearch = async (searchPhrase: string, matchTokens: string[]): Promise<FigureCandidate[]> => {
        if (!searchPhrase || matchTokens.length === 0) return [];
        const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=${encodeURIComponent(searchPhrase)}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=640&format=json&origin=*`;
        const resp = await fetchWithTimeout(apiUrl, {
          headers: { 'User-Agent': 'ResearchFlowAI/1.0 (mailto:researchflow@example.edu)' },
        }, 6500);
        if (!resp.ok) return [];
        const json = (await resp.json()) as {
          error?: unknown;
          query?: { pages?: Record<string, { title?: string; imageinfo?: Array<Record<string, unknown>> }> };
        };
        if (json.error || !json.query?.pages) return [];
        return mapPagesToCandidates(Object.values(json.query.pages) as Parameters<typeof mapPagesToCandidates>[0], matchTokens);
      };

      const fetchWikipediaTopicFigures = async (rawTopic: string, matchTokens: string[]): Promise<FigureCandidate[]> => {
        if (!rawTopic || matchTokens.length === 0) return [];
        const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrnamespace=0&gsrlimit=8&gsrsearch=${encodeURIComponent(rawTopic)}&prop=pageimages&piprop=name&format=json&origin=*`;
        const resp = await fetchWithTimeout(wikiUrl, {
          headers: { 'User-Agent': 'ResearchFlowAI/1.0 (mailto:researchflow@example.edu)' },
        }, 6500);
        if (!resp.ok) return [];
        const json = (await resp.json()) as {
          query?: { pages?: Record<string, { pageimage?: string }> };
        };
        const fileNames = Array.from(
          new Set(
            Object.values(json.query?.pages || {})
              .map((p) => String(p.pageimage || '').trim())
              .filter(Boolean)
          )
        ).slice(0, 8);
        if (fileNames.length === 0) return [];
        const titlesParam = fileNames.map((n) => `File:${n}`).join('|');
        const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titlesParam)}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=640&format=json&origin=*`;
        const cResp = await fetchWithTimeout(commonsUrl, {
          headers: { 'User-Agent': 'ResearchFlowAI/1.0 (mailto:researchflow@example.edu)' },
        }, 6500);
        if (!cResp.ok) return [];
        const cJson = (await cResp.json()) as {
          query?: { pages?: Record<string, { title?: string; imageinfo?: Array<Record<string, unknown>> }> };
        };
        if (!cJson.query?.pages) return [];
        return mapPagesToCandidates(Object.values(cJson.query.pages) as Parameters<typeof mapPagesToCandidates>[0], matchTokens);
      };

      const topicTokens = extractMatchTokens(fallbackQuery);
      const topicPhrase = topicTokens.slice(0, 3).join(' ');
      const poolMap = new Map<string, FigureCandidate>();
      const addToPool = (items: FigureCandidate[]) => {
        for (const item of items) {
          if (!poolMap.has(item.thumbUrl) || item.score > (poolMap.get(item.thumbUrl)?.score || 0)) {
            poolMap.set(item.thumbUrl, item);
          }
        }
      };

      if (topicTokens.length > 0) {
        const [wikiFigs, commonsTopic, commonsFirstTok] = await Promise.all([
          fetchWikipediaTopicFigures(fallbackQuery, topicTokens).catch(() => []),
          fetchCommonsSearch(topicPhrase, topicTokens).catch(() => []),
          topicTokens[0]
            ? fetchCommonsSearch(`${topicTokens[0]} diagram`, [topicTokens[0]]).catch(() => [])
            : Promise.resolve([]),
        ]);
        addToPool(wikiFigs);
        addToPool(commonsTopic);
        addToPool(commonsFirstTok);
      }

      const topicPool = Array.from(poolMap.values()).sort((a, b) => b.score - a.score);
      const stripScore = ({ score: _s, ...rest }: FigureCandidate) => rest;

      for (let idx = 0; idx < papers.length; idx++) {
        const p = papers[idx];
        const pid = String(p.id || '');
        if (!pid) continue;
        const pTokens = extractMatchTokens(p.title || '');
        const allTokens = pTokens.length > 0 ? pTokens : topicTokens;

        // Only issue direct per-paper search for the first 3 papers to avoid Wikimedia rate limits
        let chosen: FigureCandidate | null = null;
        if (idx < 3 && pTokens.length >= 2) {
          const perPaper = await fetchCommonsSearch(pTokens.slice(0, 3).join(' '), allTokens).catch(() => []);
          chosen = perPaper.find((img) => !usedUrls.has(img.thumbUrl)) || null;
        }
        if (!chosen && topicPool.length > 0) {
          chosen =
            topicPool.find((img) => !usedUrls.has(img.thumbUrl) && scoreCandidate(img.title, img.caption, allTokens) > 0) ||
            topicPool.find((img) => !usedUrls.has(img.thumbUrl) && scoreCandidate(img.title, img.caption, topicTokens) >= 3) ||
            null;
        }
        if (chosen) {
          usedUrls.add(chosen.thumbUrl);
          figuresByPaperId[pid] = stripScore(chosen);
        } else {
          figuresByPaperId[pid] = null;
        }
      }

      return res.json({ figuresByPaperId, sourceName: 'Wikimedia Commons' });
    } catch (err) {
      return res.json({
        figuresByPaperId: {},
        sourceName: 'Wikimedia Commons',
        note: err instanceof Error ? err.message : 'Images unavailable',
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
        const ds = normalizeDataSummaryServer(context.dataSummary);
        if (!ds.hasDataset || ds.rowCount === 0) {
          return res.json({
            agentId,
            output: {
              aiInterpretation: 'Not available — no dataset was uploaded for this project. Upload a CSV, TSV, XLSX, or XLS file to run exploratory analysis and statistical testing.',
            },
            providerUsed: 'Deterministic Guard',
          });
        }
        const outlierTotal = Number((context.dataSummary as Record<string, unknown> | undefined)?.outlierCount || 0);
        const dupRemoved = Number((context.dataSummary as Record<string, unknown> | undefined)?.duplicatesRemoved || 0);
        const parts = [
          `Exploratory analysis completed on ${ds.rowCount} valid records from "${ds.fileName}" (${ds.numericColumns.length} analytical numeric, ${ds.categoricalColumns.length} analytical categorical`,
        ];
        if (ds.excludedIdentifierColumns.length > 0) {
          parts.push(`; excluded ID column(s): ${ds.excludedIdentifierColumns.join(', ')}`);
        }
        parts.push(').');
        if (dupRemoved > 0) parts.push(` Removed ${dupRemoved} duplicate row(s).`);
        if (outlierTotal > 0) parts.push(` Flagged ${outlierTotal} IQR outlier value(s) across numeric fields.`);
        if (ds.suitabilityAssessment && ds.suitabilityAssessment !== 'Not available') {
          parts.push(` ${ds.suitabilityAssessment}`);
        } else {
          parts.push(' Inspect descriptive statistics, outliers, and correlations prior to inferential hypothesis testing.');
        }
        return res.json({
          agentId,
          output: {
            aiInterpretation: parts.join(''),
          },
          providerUsed: 'Deterministic Analytical Engine',
        });
      }

      if (agentId === 'experiment') {
        const experiments = (context.experiments || []) as Array<Record<string, unknown>>;
        const testable = experiments.filter((e) => e.decision !== 'Test Unsuitable');
        if (testable.length === 0) {
          return res.json({
            agentId,
            output: {
              overallSummary: experiments.length > 0
                ? `${experiments.length} candidate test(s) were marked Test Unsuitable for the provided dataset/variables. No inferential p-values were claimed.`
                : 'Not available — no statistical experiments were executed.',
            },
            providerUsed: 'Deterministic Guard',
          });
        }
        const sigCount = testable.filter((e) => e.isSignificant).length;
        const uniquePairs = new Set(testable.map((e) => String(e.evidencePairKey || e.id)));
        const sigPairs = new Set(
          testable.filter((e) => e.isSignificant).map((e) => String(e.evidencePairKey || e.id))
        );
        const unsuitableCount = experiments.length - testable.length;
        const summaryParts = [
          `Executed ${testable.length} exact statistical test(s) spanning ${uniquePairs.size} independent variable pair(s) on the cleaned working dataset.`,
          ` ${sigCount}/${testable.length} raw test(s) (${sigPairs.size}/${uniquePairs.size} unique pair(s)) rejected H0 at α = 0.05.`,
        ];
        if (unsuitableCount > 0) {
          summaryParts.push(` ${unsuitableCount} test(s) were skipped as unsuitable.`);
        }
        if (testable.length > uniquePairs.size) {
          summaryParts.push(' Paired tests sharing the same variables represent complementary summaries rather than independent confirmations.');
        }
        return res.json({
          agentId,
          output: {
            overallSummary: summaryParts.join(''),
          },
          providerUsed: 'Deterministic Statistical Engine',
        });
      }

      const project = (context.project || {}) as Record<string, unknown>;
      const papers = (context.papers || []) as RealPaper[];
      const dataSummary = normalizeDataSummaryServer(context.dataSummary);
      const leadPlan = context.leadPlan || null;
      const hypotheses = context.hypotheses || [];
      const experiments = context.experiments || [];
      const critic = context.critic || null;

      let sysPrompt = '';
      let userPrompt = '';
      let schema: Record<string, unknown> | undefined;

      if (agentId === 'lead') {
        sysPrompt = 'You are the Research Lead Agent, principal coordinator of a 7-agent scientific automation team. Understand the exact research question, domain, researchType, and researchApproach. Identify the main problem, refined objectives, appropriate methodology (never claim causation for observational/correlational studies), expected independent/dependent variable roles when applicable, and coordinate tasks across the other 6 agents.';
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
        sysPrompt = 'You are the Literature Agent. Synthesize ONLY the real retrieved scientific papers provided below. Never invent papers, authors, DOIs, or claims. If metadata or abstract details are missing, write "Not available". For each paper, extract objectives, methodology, findings, and relevance to the research question strictly from the provided abstract/title.';
        userPrompt = `Research Project: ${JSON.stringify(project)}\nLead Plan: ${JSON.stringify(leadPlan).slice(0, 600)}\nRetrieved Real Papers: ${JSON.stringify(papers.map((p) => ({ id: p.id, title: p.title, year: p.year, venue: p.venue, doi: p.doi, citationCount: p.citationCount, abstract: p.abstract.slice(0, 380) })))}`;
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
                properties: {
                  id: { type: 'string' },
                  summary: { type: 'string' },
                  objectives: { type: 'string' },
                  methodology: { type: 'string' },
                  findings: { type: 'string' },
                  relevance: { type: 'string' },
                },
                required: ['id', 'summary'],
              },
            },
          },
          required: ['literatureReview', 'commonFindings', 'methodologyComparison', 'researchGaps', 'limitationsOfExistingWork'],
        };
      } else if (agentId === 'hypothesis') {
        sysPrompt = 'You are the Hypothesis Agent. Formulate 1 to 3 testable scientific hypotheses directly answering the research question using ONLY exact non-identifier, non-constant column names from dataSummary.numericColumns and dataSummary.categoricalColumns. NEVER use columns listed in excludedIdentifierColumns (IDs, serial numbers, roll numbers, indexes). Do NOT invent column names or unrelated variables. Each recommendedTest MUST be one of: "Independent T-test", "Paired T-test", "Chi-square Test", "ANOVA", "Pearson Correlation", "Spearman Correlation", "Linear Regression". Match test type strictly to variable types (numeric-numeric -> Pearson/Spearman/Linear Regression; categorical-numeric -> Independent T-test for 2 levels or ANOVA for 3+; categorical-categorical -> Chi-square).';
        userPrompt = `Project: ${JSON.stringify(project)}\nLead Plan: ${JSON.stringify(leadPlan).slice(0, 700)}\nDataset Summary: ${JSON.stringify(dataSummary).slice(0, 2600)}\nPapers count: ${papers.length}`;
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
        sysPrompt = 'You are the Critic Agent, a rigorous peer-review quality evaluator. Independently verify: (1) research question vs methodology alignment, (2) dataset suitability and identifier exclusion, (3) hypothesis vs experiment exact variable match, (4) p < 0.05 vs Reject H0 decision consistency, (5) multiple testing (Holm-Bonferroni) and whether Pearson Correlation + Simple Linear Regression test the same pair (non-independent evidence), (6) causal overclaims in correlational/observational studies, and (7) literature grounding. Do NOT approve unresolved High-severity inconsistencies. reviewStatus must be "Approved", "Approved with Limitations", or "Needs Revision". targetAgent must be one of "lead","literature","data","hypothesis","experiment","critic","report".';
        userPrompt = `Project: ${JSON.stringify(project)}\nLead Plan: ${JSON.stringify(leadPlan).slice(0, 700)}\nPapers retrieved: ${papers.length}\nDataset summary: ${JSON.stringify(dataSummary).slice(0, 1800)}\nHypotheses: ${JSON.stringify(hypotheses).slice(0, 1500)}\nCalculated Experiments: ${JSON.stringify(experiments).slice(0, 2400)}`;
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
        sysPrompt = 'You are the Report Agent. Draft a formal, rigorous 14-section academic research report using ONLY verified data, retrieved papers, exact calculated test statistics, and critic findings provided. CRITICAL RULES: (1) Always include the exact dataset fileName and rowCount when dataSummary.hasDataset is true — NEVER write "undefined" or "0 dataset records". (2) Copy exact test statistics, slopes, intercepts, R², p-values, and H0 decisions verbatim. (3) Distinguish total executed tests from unique independent variable pairs (never count Pearson + Simple Linear Regression on the same pair as two independent confirmations). (4) NEVER claim causation for observational, descriptive, exploratory, or correlational studies. (5) If data or references are missing, state "Not available".';
        userPrompt = `Project: ${JSON.stringify(project)}\nLead Plan: ${JSON.stringify(leadPlan).slice(0, 600)}\nReal Papers: ${JSON.stringify(papers.map((p) => ({ title: p.title, authors: p.authors, year: p.year, venue: p.venue, doi: p.doi })))}\nDataset: ${JSON.stringify(dataSummary).slice(0, 1800)}\nHypotheses: ${JSON.stringify(hypotheses).slice(0, 1400)}\nExact Statistical Results: ${JSON.stringify(experiments).slice(0, 2400)}\nCritic Audit: ${JSON.stringify(critic).slice(0, 1600)}`;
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
