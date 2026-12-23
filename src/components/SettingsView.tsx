import React, { useEffect, useState } from 'react';
import { Briefcase, Building2, Check, ChevronDown, Cpu, Loader2, Mail, Save, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { LLMProvider } from '../types/research';

export function SettingsView() {
  const { user, profile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [institution, setInstitution] = useState(profile?.institution || '');
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || 'Researcher');
  const [preferredProvider, setPreferredProvider] = useState<LLMProvider>(profile?.preferredProvider || 'gemini');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [serverCaps, setServerCaps] = useState<Record<string, boolean> | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setServerCaps(d.providers || null))
      .catch(() => setServerCaps(null));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await refreshProfile({ fullName, institution, roleTitle, preferredProvider });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2747] dark:text-white">
          Profile &amp; Platform Configuration
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage your researcher profile and default multi-agent orchestration provider.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200"
      >
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-purple-400 via-pink-400 to-teal-400 opacity-85"
        />
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="group">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                  <User className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-300" />
                </span>
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-gradient-to-r from-sky-50/45 to-[#F8FAFC] dark:from-sky-500/5 dark:to-[#060911] border border-sky-200/85 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs hover:border-sky-300 dark:hover:border-sky-400/40 focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-sky-200/70 dark:focus:ring-sky-500/20 transition-all"
              />
            </div>

            <div className="group">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="w-6 h-6 rounded-lg bg-pink-100 dark:bg-pink-500/20 border border-pink-200 dark:border-pink-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                  <Mail className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" />
                </span>
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={user?.email || profile?.email || ''}
                className="w-full px-3.5 py-2.5 text-sm bg-gradient-to-r from-pink-50/40 to-slate-100/90 dark:from-pink-500/5 dark:to-slate-900 border border-pink-200/75 dark:border-[#1E293B] rounded-xl text-slate-500 dark:text-slate-400 shadow-2xs cursor-not-allowed"
              />
            </div>

            <div className="group">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="w-6 h-6 rounded-lg bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                  <Building2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-300" />
                </span>
                Institution / University
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Department of AIML"
                className="w-full px-3.5 py-2.5 text-sm bg-gradient-to-r from-teal-50/45 to-[#F8FAFC] dark:from-teal-500/5 dark:to-[#060911] border border-teal-200/85 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white placeholder-slate-400 shadow-2xs hover:border-teal-300 dark:hover:border-teal-400/40 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-200/70 dark:focus:ring-teal-500/20 transition-all"
              />
            </div>

            <div className="group">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="w-6 h-6 rounded-lg bg-orange-100 dark:bg-orange-500/20 border border-orange-200 dark:border-orange-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                  <Briefcase className="w-3.5 h-3.5 text-orange-600 dark:text-orange-300" />
                </span>
                Role Title
              </label>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-gradient-to-r from-orange-50/45 to-[#F8FAFC] dark:from-orange-500/5 dark:to-[#060911] border border-orange-200/85 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs hover:border-orange-300 dark:hover:border-orange-400/40 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200/70 dark:focus:ring-orange-500/20 transition-all"
              />
            </div>

            <div className="sm:col-span-2 rounded-xl p-4 bg-gradient-to-r from-purple-50/70 via-sky-50/55 to-emerald-50/50 dark:from-purple-500/10 dark:via-[#0B172E]/65 dark:to-emerald-500/10 border border-purple-200/75 dark:border-purple-400/25 shadow-2xs hover:border-purple-300/90 dark:hover:border-purple-400/40 transition-colors">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                <span className="w-6 h-6 rounded-lg bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-400/30 flex items-center justify-center shrink-0 shadow-2xs">
                  <Cpu className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                </span>
                Default AI Provider
              </label>
              <div className="relative">
                <select
                  value={preferredProvider}
                  onChange={(e) => setPreferredProvider(e.target.value as LLMProvider)}
                  className="w-full appearance-none pl-3.5 pr-10 py-2.5 text-sm bg-white/95 dark:bg-[#060911] border border-purple-200/85 dark:border-[#1E293B] rounded-xl text-slate-900 dark:text-white shadow-2xs focus:outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-purple-200/70 dark:focus:ring-purple-500/20 transition-all cursor-pointer"
                >
                  <option value="gemini">Server Gemini Engine (Default)</option>
                  <option value="groq">Groq</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="offline">Offline Deterministic Analytical Mode</option>
                </select>
                <ChevronDown className="w-4 h-4 text-purple-500 dark:text-purple-300 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-white text-sm font-semibold rounded-xl shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                saved
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700'
                  : 'bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8]'
              }`}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : saved ? (
                <Check className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saved ? 'Saved' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-3 shadow-xs">
        <h2 className="font-display text-base font-semibold text-[#0F2747] dark:text-white">
          Server Provider Availability
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Provider keys are managed strictly on the server via environment secrets. No API keys are entered or exposed in the browser.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 text-xs font-mono">
          {['gemini', 'groq', 'openai', 'anthropic', 'offline'].map((p) => {
            const avail = serverCaps?.[p] ?? p === 'offline';
            return (
              <div key={p} className="border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060911] rounded-lg p-3">
                <div className="uppercase text-slate-800 dark:text-slate-200 font-semibold">{p}</div>
                <div className={`mt-1 ${avail ? 'text-[#0D9488]' : 'text-slate-400'}`}>
                  {avail ? 'Available' : 'Not set'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-2 text-sm text-slate-600 dark:text-slate-300 shadow-xs">
        <h2 className="font-display text-base font-semibold text-[#0F2747] dark:text-white">
          Standalone Python FastAPI + LangGraph Backend
        </h2>
        <p className="text-xs leading-relaxed">
          Complete Python source files for FastAPI, LangGraph StateGraph orchestration, SQLite persistence, Pandas/NumPy/SciPy/Statsmodels experimentation, OpenAlex/Semantic Scholar retrieval, and startup scripts are packaged under <code className="font-mono text-[#1D4ED8] dark:text-[#38BDF8]">/backend</code> for local academic deployment.
        </p>
      </div>
    </div>
  );
}
