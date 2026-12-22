import React, { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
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
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Profile &amp; Platform Configuration
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage your researcher profile and default multi-agent orchestration provider.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Email Address</label>
            <input
              type="email"
              disabled
              value={user?.email || profile?.email || ''}
              className="w-full px-3.5 py-2 text-sm bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Institution / University</label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Department of AIML"
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Role Title</label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default AI Provider</label>
            <select
              value={preferredProvider}
              onChange={(e) => setPreferredProvider(e.target.value as LLMProvider)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#080D17] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            >
              <option value="gemini">Server Gemini Engine (Default)</option>
              <option value="groq">Groq</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="offline">Offline Deterministic Analytical Mode</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : null}
            {saved ? 'Saved' : 'Save Changes'}
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Server Provider Availability
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Provider keys are managed strictly on the server via environment secrets. No API keys are entered or exposed in the browser.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 text-xs font-mono">
          {['gemini', 'groq', 'openai', 'anthropic', 'offline'].map((p) => {
            const avail = serverCaps?.[p] ?? p === 'offline';
            return (
              <div key={p} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                <div className="uppercase text-slate-700 dark:text-slate-200 font-semibold">{p}</div>
                <div className={`mt-1 ${avail ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                  {avail ? 'Available' : 'Not set'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2 text-sm text-slate-600 dark:text-slate-300">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Standalone Python FastAPI + LangGraph Backend
        </h2>
        <p className="text-xs leading-relaxed">
          Complete Python source files for FastAPI, LangGraph StateGraph orchestration, SQLite persistence, Pandas/NumPy/SciPy/Statsmodels experimentation, OpenAlex/Semantic Scholar retrieval, and startup scripts are packaged under <code className="font-mono text-blue-600 dark:text-cyan-400">/backend</code> for local academic deployment.
        </p>
      </div>
    </div>
  );
}
