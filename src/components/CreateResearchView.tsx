import React, { useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  ArrowRight,
  ChevronDown,
  Compass,
  Cpu,
  Database,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Globe,
  HelpCircle,
  ListChecks,
  Loader2,
  PenLine,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
} from 'lucide-react';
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

  const inputBaseClass =
    'w-full py-2.5 text-sm bg-[#F8FAFC]/90 dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white placeholder-slate-400 shadow-2xs transition-all duration-200 hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-[#060911] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#38BDF8] focus:ring-4 focus:ring-[#1D4ED8]/10 dark:focus:ring-[#38BDF8]/10';

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-6">
      {/* Page Header */}
      <div className="flex items-start gap-4">
        <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-[#0891B2] flex items-center justify-center text-white shadow-sm shrink-0 mt-0.5">
          <FilePlus2 className="w-5 h-5" />
        </span>
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2747] dark:text-white">
            Create Research Project
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            Define your research problem and optionally attach a CSV or Excel dataset. The seven AI agents will execute a coordinated workflow automatically.
          </p>
        </div>
      </div>

      {formError && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs sm:text-sm font-medium text-red-700 dark:text-red-200 shadow-2xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleCreate} className="space-y-6">
        {/* Section 1: Research Details */}
        <section className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-sky-50/95 via-purple-50/55 to-teal-50/65 dark:from-[#0F1B33]/90 dark:via-[#151530]/70 dark:to-[#0A1C20]/70 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-100 via-blue-100 to-purple-100 dark:from-[#1D4ED8]/25 dark:via-sky-500/20 dark:to-purple-500/20 border border-blue-200/80 dark:border-[#38BDF8]/25 flex items-center justify-center shrink-0 shadow-2xs">
              <FileText className="w-5 h-5 text-[#1D4ED8] dark:text-[#38BDF8]" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2747] dark:text-white">
                Research Details
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Core title, domain classification, research question, and study objectives
              </p>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                <span className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-400/25 flex items-center justify-center shrink-0">
                  <PenLine className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-300" />
                </span>
                <span>Research Title *</span>
              </label>
              <input
                type="text"
                required
                maxLength={220}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Impact of Adaptive AI Tutoring on Undergraduate Statistics Performance"
                className={`${inputBaseClass} px-3.5`}
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                <span className="w-6 h-6 rounded-lg bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/25 flex items-center justify-center shrink-0">
                  <Globe className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                </span>
                <span>Research Domain *</span>
              </label>
              <div className="relative">
                <input
                  list="domain-options"
                  required
                  maxLength={100}
                  value={form.domain}
                  onChange={(e) => setForm({ ...form, domain: e.target.value })}
                  className={`${inputBaseClass} px-3.5 focus:border-purple-400 dark:focus:border-purple-400 focus:ring-purple-500/10`}
                />
                <datalist id="domain-options">
                  {DOMAIN_SUGGESTIONS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                <span className="w-6 h-6 rounded-lg bg-pink-100 dark:bg-pink-500/20 border border-pink-200 dark:border-pink-400/25 flex items-center justify-center shrink-0">
                  <Tag className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" />
                </span>
                <span>Research Subdomain</span>
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.subdomain}
                onChange={(e) => setForm({ ...form, subdomain: e.target.value })}
                placeholder="e.g., Learning Analytics, Time-Series Forecasting"
                className={`${inputBaseClass} px-3.5 focus:border-pink-400 dark:focus:border-pink-400 focus:ring-pink-500/10`}
              />
            </div>

            <div className="md:col-span-2 rounded-2xl bg-gradient-to-br from-sky-50/85 via-indigo-50/55 to-purple-50/65 dark:from-[#09152B]/80 dark:via-[#121633]/75 dark:to-[#181330]/75 border border-indigo-200/80 dark:border-indigo-400/25 p-4 shadow-2xs hover:shadow-xs transition-all">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2.5">
                <span className="w-6 h-6 rounded-lg bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/25 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                </span>
                <span>Research Question *</span>
              </label>
              <textarea
                required
                rows={2}
                maxLength={1200}
                value={form.researchQuestion}
                onChange={(e) => setForm({ ...form, researchQuestion: e.target.value })}
                placeholder="Does AI-assisted instruction significantly improve post-test scores compared to traditional lecture delivery?"
                className="w-full px-3.5 py-2.5 text-sm bg-white/95 dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white placeholder-slate-400 shadow-2xs transition-all duration-200 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#38BDF8] focus:ring-4 focus:ring-[#1D4ED8]/10 dark:focus:ring-[#38BDF8]/10"
              />
            </div>

            <div className="md:col-span-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                <span className="w-6 h-6 rounded-lg bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/25 flex items-center justify-center shrink-0">
                  <AlignLeft className="w-3.5 h-3.5 text-orange-600 dark:text-orange-300" />
                </span>
                <span>Research Description</span>
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Provide background context, target population, scope, or dataset variables..."
                className={`${inputBaseClass} px-3.5 leading-relaxed focus:border-orange-400 dark:focus:border-orange-400 focus:ring-orange-500/10`}
              />
            </div>

            <div className="md:col-span-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-400/25 flex items-center justify-center shrink-0">
                  <ListChecks className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" />
                </span>
                <span>Research Objectives (one per line)</span>
              </label>
              <textarea
                rows={3}
                maxLength={3000}
                value={form.objectives}
                onChange={(e) => setForm({ ...form, objectives: e.target.value })}
                placeholder={"Review recent peer-reviewed studies\nCompare mean post-test performance across cohorts\nEvaluate effect size and methodological validity"}
                className={`${inputBaseClass} px-3.5 leading-relaxed focus:border-emerald-400 dark:focus:border-emerald-400 focus:ring-emerald-500/10`}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Research Configuration */}
        <section className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-teal-50/85 via-sky-50/75 to-pink-50/55 dark:from-[#081C1B]/80 dark:via-[#0F1B33]/85 dark:to-[#1D101B]/65 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-100 via-sky-100 to-purple-100 dark:from-teal-500/25 dark:via-sky-500/20 dark:to-purple-500/20 border border-teal-200/80 dark:border-[#38BDF8]/25 flex items-center justify-center shrink-0 shadow-2xs">
              <SlidersHorizontal className="w-5 h-5 text-[#0D9488] dark:text-[#38BDF8]" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2747] dark:text-white">
                Research Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Methodology parameters, AI orchestration provider, and optional empirical dataset
              </p>
            </div>
          </div>

          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                  <span className="w-6 h-6 rounded-lg bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/25 flex items-center justify-center shrink-0">
                    <FlaskConical className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                  </span>
                  <span>Research Type</span>
                </label>
                <div className="relative">
                  <select
                    value={form.researchType}
                    onChange={(e) => setForm({ ...form, researchType: e.target.value as ResearchType })}
                    className={`${inputBaseClass} appearance-none pl-3.5 pr-10 cursor-pointer focus:border-teal-400 dark:focus:border-teal-400 focus:ring-teal-500/10`}
                  >
                    <option value="Quantitative">Quantitative</option>
                    <option value="Qualitative">Qualitative</option>
                    <option value="Mixed Methods">Mixed Methods</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-teal-600/70 dark:text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                  <span className="w-6 h-6 rounded-lg bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/25 flex items-center justify-center shrink-0">
                    <Compass className="w-3.5 h-3.5 text-orange-600 dark:text-orange-300" />
                  </span>
                  <span>Research Approach</span>
                </label>
                <div className="relative">
                  <select
                    value={form.researchApproach}
                    onChange={(e) => setForm({ ...form, researchApproach: e.target.value as ResearchApproach })}
                    className={`${inputBaseClass} appearance-none pl-3.5 pr-10 cursor-pointer focus:border-orange-400 dark:focus:border-orange-400 focus:ring-orange-500/10`}
                  >
                    <option value="Experimental">Experimental</option>
                    <option value="Observational">Observational</option>
                    <option value="Descriptive">Descriptive</option>
                    <option value="Exploratory">Exploratory</option>
                    <option value="Comparative">Comparative</option>
                    <option value="Correlational">Correlational</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-orange-600/70 dark:text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200 mb-2">
                  <span className="w-6 h-6 rounded-lg bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/25 flex items-center justify-center shrink-0">
                    <Cpu className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                  </span>
                  <span>AI Orchestration Provider</span>
                </label>
                <div className="relative">
                  <select
                    value={form.llmProvider}
                    onChange={(e) => setForm({ ...form, llmProvider: e.target.value as LLMProvider })}
                    className={`${inputBaseClass} bg-gradient-to-r from-purple-50/45 via-[#F8FAFC] to-sky-50/45 dark:from-[#13102B]/70 dark:via-[#060911] dark:to-[#081326]/70 appearance-none pl-3.5 pr-10 cursor-pointer focus:border-purple-400 dark:focus:border-purple-400 focus:ring-purple-500/10`}
                  >
                    <option value="gemini">Server Gemini Engine (Default — Configured)</option>
                    <option value="groq">Groq (falls back to Gemini if server key absent)</option>
                    <option value="openai">OpenAI (falls back to Gemini if server key absent)</option>
                    <option value="anthropic">Anthropic (falls back to Gemini if server key absent)</option>
                    <option value="offline">Offline Deterministic Analytical Mode</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-purple-600/70 dark:text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            {/* Dataset Upload */}
            <div className="pt-5 border-t border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0F2747] dark:text-slate-200">
                  <span className="w-6 h-6 rounded-lg bg-pink-100 dark:bg-pink-500/20 border border-pink-200 dark:border-pink-400/25 flex items-center justify-center shrink-0">
                    <Database className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" />
                  </span>
                  <span>Dataset Upload (Optional — CSV, TSV, XLSX, XLS)</span>
                </label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  If omitted, no empirical dataset or statistical tests will be fabricated.
                </span>
              </div>

              {!form.dataset ? (
                <label className="group flex flex-col items-center justify-center border-2 border-dashed border-sky-300/80 dark:border-[#1E3A5F] hover:border-[#1D4ED8] dark:hover:border-[#38BDF8] rounded-2xl p-7 cursor-pointer bg-gradient-to-br from-sky-50/80 via-purple-50/45 to-teal-50/65 dark:from-[#0A1428]/75 dark:via-[#14122D]/60 dark:to-[#081C1B]/65 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
                  <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-100 via-blue-100 to-purple-100 dark:from-[#1D4ED8]/25 dark:via-sky-500/20 dark:to-purple-500/20 border border-blue-200/80 dark:border-[#38BDF8]/30 shadow-xs flex items-center justify-center mb-3 group-hover:scale-105 transition-transform duration-200">
                    {parsingFile ? (
                      <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8] dark:text-[#38BDF8]" />
                    ) : (
                      <Upload className="w-5 h-5 text-[#1D4ED8] dark:text-[#38BDF8]" />
                    )}
                  </span>
                  <span className="text-sm font-semibold text-[#0F2747] dark:text-slate-100">
                    {parsingFile ? 'Validating and parsing dataset...' : 'Click to upload CSV, TSV, XLSX, or XLS'}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Max 10 MB · Original file preserved read-only
                  </span>
                  <input type="file" accept=".csv,.tsv,.xlsx,.xls" className="hidden" onChange={handleFileChange} />
                </label>
              ) : (
                <div className="border border-emerald-200/90 dark:border-[#1E293B] rounded-2xl overflow-hidden shadow-xs">
                  <div className="p-3.5 bg-gradient-to-r from-emerald-50/85 via-teal-50/55 to-sky-50/65 dark:from-[#081D1B]/80 dark:via-[#0A1822]/80 dark:to-[#0A1428]/75 flex items-center justify-between gap-4 border-b border-emerald-200/70 dark:border-[#1E293B]">
                    <div className="flex items-center gap-2.5 text-xs min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-emerald-100/90 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/25 flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      </span>
                      <span className="font-semibold text-[#0F2747] dark:text-white truncate">{form.dataset.fileName}</span>
                      <span className="text-teal-700 dark:text-teal-300 font-mono tabular-nums shrink-0">
                        {form.dataset.rowCount} rows · {form.dataset.colCount} columns
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, dataset: null })}
                      className="text-slate-400 hover:text-rose-500 p-1.5 rounded-lg hover:bg-white/80 dark:hover:bg-slate-800/60 transition-colors"
                      aria-label="Remove uploaded dataset"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="overflow-x-auto max-h-48 bg-white dark:bg-[#060911]">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                        <tr>
                          {form.dataset.columns.slice(0, 8).map((c) => (
                            <th key={c} className="py-2 px-3 whitespace-nowrap font-semibold">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-slate-700 dark:text-slate-300 tabular-nums">
                        {form.dataset.rawPreview.slice(0, 5).map((row, idx) => (
                          <tr key={idx} className="hover:bg-sky-50/40 dark:hover:bg-slate-900/40">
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
            <div className="pt-5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => {
                  setForm(INITIAL_FORM(defaultProvider));
                  setFileError(null);
                  setFormError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50/80 dark:hover:bg-rose-500/10 transition-all duration-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Form
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={handleDraft}
                  className="px-4 py-2.5 text-xs sm:text-sm font-semibold border border-purple-200/90 dark:border-[#1E293B] rounded-xl bg-gradient-to-r from-purple-50/60 to-sky-50/60 dark:from-[#0D131F] dark:to-[#060911] text-[#0F2747] dark:text-slate-200 hover:from-purple-100/70 hover:to-sky-100/70 dark:hover:bg-slate-800/60 hover:border-purple-300 dark:hover:border-slate-700 shadow-2xs hover:shadow-xs hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center gap-2"
                >
                  {submitting === 'draft' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-[#38BDF8]" />
                  ) : (
                    <Save className="w-4 h-4 text-purple-600 dark:text-purple-300" />
                  )}
                  Save Draft
                </button>
                <button
                  type="submit"
                  disabled={submitting !== null}
                  className="px-5 py-2.5 text-xs sm:text-sm font-semibold bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] disabled:opacity-60 text-white rounded-xl shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center gap-2"
                >
                  {submitting === 'start' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  Create Research
                </button>
              </div>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}
