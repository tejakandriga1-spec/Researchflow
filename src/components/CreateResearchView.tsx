import React, { useState } from 'react';
import { FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import {
  DatasetStore,
  LLMProvider,
  ResearchApproach,
  ResearchType,
} from '../types/research';
import { parseDatasetFile } from '../utils/datasetParser';

export interface CreateResearchFormData {
  title: string;
  domain: string;
  subdomain: string;
  researchQuestion: string;
  description: string;
  objectives: string;
  researchType: ResearchType;
  researchApproach: ResearchApproach;
  llmProvider: LLMProvider;
  dataset: DatasetStore | null;
}

interface CreateResearchViewProps {
  defaultProvider: LLMProvider;
  onSaveDraft: (data: CreateResearchFormData) => Promise<void>;
  onCreateAndStart: (data: CreateResearchFormData) => Promise<void>;
}

const DOMAIN_SUGGESTIONS = [
  'Artificial Intelligence & Machine Learning',
  'Healthcare & Biomedical Science',
  'Climate & Renewable Energy',
  'Educational Technology',
  'Economics & FinTech',
  'Cybersecurity & Distributed Systems',
  'Materials Science',
  'Behavioral Psychology',
];

const INITIAL_FORM = (provider: LLMProvider): CreateResearchFormData => ({
  title: '',
  domain: 'Artificial Intelligence & Machine Learning',
  subdomain: '',
  researchQuestion: '',
  description: '',
  objectives: '',
  researchType: 'Quantitative',
  researchApproach: 'Experimental',
  llmProvider: provider,
  dataset: null,
});

export function CreateResearchView({
  defaultProvider,
  onSaveDraft,
  onCreateAndStart,
}: CreateResearchViewProps) {
  const [form, setForm] = useState<CreateResearchFormData>(INITIAL_FORM(defaultProvider));
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState<'draft' | 'start' | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    setParsingFile(true);
    try {
      const parsed = await parseDatasetFile(file);
      setForm((prev) => ({ ...prev, dataset: parsed }));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to parse dataset file.');
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const validate = (): string | null => {
    if (form.title.trim().length < 3) return 'Research Title must be at least 3 characters.';
    if (form.domain.trim().length < 2) return 'Please select or enter a Research Domain.';
    if (form.researchQuestion.trim().length < 10) return 'Research Question must be at least 10 characters.';
    return null;
  };

  const handleDraft = async () => {
    setFormError(null);
    const err = validate();
    if (err) {
      setFormError(err);
      return;
    }
    setSubmitting('draft');
    try {
      await onSaveDraft(form);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Failed to save draft.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const err = validate();
    if (err) {
      setFormError(err);
      return;
    }
    setSubmitting('start');
    try {
      await onCreateAndStart(form);
    } catch (ex) {
      setFormError(ex instanceof Error ? ex.message : 'Failed to start research workflow.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Create Research Project
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Define your research problem and optionally attach a CSV or Excel dataset. The seven AI agents will execute a coordinated workflow automatically.
        </p>
      </div>

      {formError && (
        <div className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-200">
          {formError}
        </div>
      )}

      <form onSubmit={handleCreate} className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Title *
            </label>
            <input
              type="text"
              required
              maxLength={220}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Impact of Adaptive AI Tutoring on Undergraduate Statistics Performance"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Domain *
            </label>
            <input
              list="domain-options"
              required
              maxLength={100}
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
            <datalist id="domain-options">
              {DOMAIN_SUGGESTIONS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Subdomain
            </label>
            <input
              type="text"
              maxLength={120}
              value={form.subdomain}
              onChange={(e) => setForm({ ...form, subdomain: e.target.value })}
              placeholder="e.g., Learning Analytics, Time-Series Forecasting"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Question *
            </label>
            <textarea
              required
              rows={2}
              maxLength={1200}
              value={form.researchQuestion}
              onChange={(e) => setForm({ ...form, researchQuestion: e.target.value })}
              placeholder="Does AI-assisted instruction significantly improve post-test scores compared to traditional lecture delivery?"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Description
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Provide background context, target population, scope, or dataset variables..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Objectives (one per line)
            </label>
            <textarea
              rows={3}
              maxLength={3000}
              value={form.objectives}
              onChange={(e) => setForm({ ...form, objectives: e.target.value })}
              placeholder={"Review recent peer-reviewed studies\nCompare mean post-test performance across cohorts\nEvaluate effect size and methodological validity"}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Type
            </label>
            <select
              value={form.researchType}
              onChange={(e) => setForm({ ...form, researchType: e.target.value as ResearchType })}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              <option value="Quantitative">Quantitative</option>
              <option value="Qualitative">Qualitative</option>
              <option value="Mixed Methods">Mixed Methods</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Research Approach
            </label>
            <select
              value={form.researchApproach}
              onChange={(e) => setForm({ ...form, researchApproach: e.target.value as ResearchApproach })}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              <option value="Experimental">Experimental</option>
              <option value="Observational">Observational</option>
              <option value="Descriptive">Descriptive</option>
              <option value="Exploratory">Exploratory</option>
              <option value="Comparative">Comparative</option>
              <option value="Correlational">Correlational</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              AI Orchestration Provider
            </label>
            <select
              value={form.llmProvider}
              onChange={(e) => setForm({ ...form, llmProvider: e.target.value as LLMProvider })}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              <option value="gemini">Server Gemini Engine (Default — Configured)</option>
              <option value="groq">Groq (falls back to Gemini if server key absent)</option>
              <option value="openai">OpenAI (falls back to Gemini if server key absent)</option>
              <option value="anthropic">Anthropic (falls back to Gemini if server key absent)</option>
              <option value="offline">Offline Deterministic Analytical Mode</option>
            </select>
          </div>
        </div>

        {/* Dataset Upload */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Dataset Upload (Optional — CSV, XLSX, XLS)
            </label>
            <span className="text-xs text-slate-500">
              If omitted, a reproducible sample dataset will be generated automatically.
            </span>
          </div>

          {!form.dataset ? (
            <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-xl p-6 cursor-pointer bg-slate-50/70 dark:bg-[#080D17]/70 transition-colors">
              {parsingFile ? (
                <Loader2 className="w-6 h-6 animate-spin text-blue-500 mb-2" />
              ) : (
                <Upload className="w-6 h-6 text-slate-400 mb-2" />
              )}
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {parsingFile ? 'Validating and parsing dataset...' : 'Click to upload CSV, XLSX, or XLS'}
              </span>
              <span className="text-xs text-slate-500 mt-1">Max 10 MB · Original file preserved read-only</span>
              <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleFileChange} />
            </label>
          ) : (
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
              <div className="p-3.5 bg-slate-50 dark:bg-[#080D17] flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5 text-xs">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-white">{form.dataset.fileName}</span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {form.dataset.rowCount} rows · {form.dataset.colCount} columns
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, dataset: null })}
                  className="text-slate-400 hover:text-red-500 p-1"
                  aria-label="Remove uploaded dataset"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="overflow-x-auto max-h-48">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                    <tr>
                      {form.dataset.columns.slice(0, 8).map((c) => (
                        <th key={c} className="py-2 px-3 whitespace-nowrap font-medium">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                    {form.dataset.rawPreview.slice(0, 5).map((row, idx) => (
                      <tr key={idx}>
                        {form.dataset!.columns.slice(0, 8).map((c) => (
                          <td key={c} className="py-1.5 px-3 whitespace-nowrap">
                            {row[c] === null || row[c] === undefined ? <span className="text-amber-500">null</span> : String(row[c])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {fileError && <p className="text-xs text-red-600 dark:text-red-400 mt-2">{fileError}</p>}
        </div>

        {/* Form Actions */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => {
              setForm(INITIAL_FORM(defaultProvider));
              setFileError(null);
              setFormError(null);
            }}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Clear Form
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={handleDraft}
              className="px-4 py-2 text-xs sm:text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-2"
            >
              {submitting === 'draft' && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Draft
            </button>
            <button
              type="submit"
              disabled={submitting !== null}
              className="px-5 py-2 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white rounded-lg transition-colors inline-flex items-center gap-2"
            >
              {submitting === 'start' && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Research
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
