import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus, Search, Trash2 } from 'lucide-react';
import { ActivityLog, AGENTS_METADATA, ResearchProject } from '../types/research';

interface DashboardViewProps {
  userName: string;
  projects: ResearchProject[];
  activities: ActivityLog[];
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  completed: '#059669',
  running: '#0891B2',
  draft: '#64748B',
  needs_revision: '#D97706',
  failed: '#DC2626',
};

const STATUS_LABELS: Record<string, string> = {
  completed: 'Completed',
  running: 'Active',
  draft: 'Draft',
  needs_revision: 'Needs Revision',
  failed: 'Failed',
};

export function DashboardView({
  userName,
  projects,
  activities,
  loading,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
}: DashboardViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // All KPI statistics strictly derived from saved Firestore records
  const stats = useMemo(() => {
    const total = projects.length;
    const active = projects.filter((p) => p.status === 'running' || p.status === 'needs_revision').length;
    const completed = projects.filter((p) => p.status === 'completed').length;
    const failed = projects.filter((p) => p.status === 'failed').length;
    const papers = projects.reduce((sum, p) => sum + (Number(p.paperCount) || 0), 0);
    const reports = projects.filter((p) => p.reportGenerated).length;
    return { total, active, completed, failed, papers, reports };
  }, [projects]);

  const statusDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of projects) {
      counts[p.status] = (counts[p.status] || 0) + 1;
    }
    return Object.entries(counts).map(([status, value]) => ({
      name: STATUS_LABELS[status] || status,
      status,
      value,
      color: STATUS_COLORS[status] || '#64748B',
    }));
  }, [projects]);

  const progressData = useMemo(() => {
    return projects.slice(0, 7).map((p) => ({
      name: p.title.length > 18 ? `${p.title.slice(0, 18)}…` : p.title,
      progress: p.progress || 0,
      papers: p.paperCount || 0,
    }));
  }, [projects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        p.researchQuestion.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [projects, searchTerm, statusFilter]);

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'running' || p.status === 'needs_revision'),
    [projects]
  );

  const firstName = userName.split(' ')[0] || 'Researcher';

  const formatTimestamp = (ts: unknown): string => {
    const ms = (ts as { toMillis?: () => number } | undefined)?.toMillis?.();
    if (!ms) return 'Just now';
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monitor multi-agent research workflows, retrieved literature, and generated reports saved in your account.
          </p>
        </div>
        <button
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Quick Create Research
        </button>
      </div>

      {/* 6 Statistics Cards (Strict database records) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          { label: 'Total Projects', value: stats.total },
          { label: 'Active Projects', value: stats.active },
          { label: 'Completed', value: stats.completed },
          { label: 'Failed Workflows', value: stats.failed },
          { label: 'Research Papers', value: stats.papers },
          { label: 'Reports Generated', value: stats.reports },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
            <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
              {loading ? '—' : kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row: Research Progress & Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Research Progress Overview
            </h2>
            <span className="text-xs font-mono text-slate-400">Workflow Completion %</span>
          </div>
          {progressData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              Create your first research project to visualize live workflow completion.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={progressData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="progress" name="Completion %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            Project Status Distribution
          </h2>
          {statusDistribution.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              No saved projects yet.
            </div>
          ) : (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={2}
                  >
                    {statusDistribution.map((entry) => (
                      <Cell key={entry.status} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-2 space-y-1.5 text-xs">
            {statusDistribution.map((entry) => (
              <div key={entry.status} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                  {entry.name}
                </span>
                <span className="font-mono tabular-nums font-medium">{entry.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Research Projects Table */}
      <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Research Projects
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title or domain..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#080D17] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#080D17] rounded-lg">
              {['all', 'running', 'completed', 'draft', 'failed'].map((key) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {key === 'all' ? 'All' : STATUS_LABELS[key] || key}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {projects.length === 0
                ? 'No research projects yet. Launch your first multi-agent research workflow to begin.'
                : 'No projects match your current search or filter.'}
            </p>
            {projects.length === 0 && (
              <button
                onClick={onCreateNew}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Research Project
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5 font-medium">Project</th>
                  <th className="py-3 px-4 font-medium">Domain / Type</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Progress</th>
                  <th className="py-3 px-4 font-medium text-right">Papers</th>
                  <th className="py-3 px-4 font-medium">Updated</th>
                  <th className="py-3 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filteredProjects.map((p) => (
                  <tr
                    key={p.projectId}
                    onClick={() => onOpenProject(p.projectId)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900 dark:text-white max-w-xs truncate">{p.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                        {p.researchQuestion}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {p.domain} <span aria-hidden="true">·</span> {p.researchType}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap" style={{ color: STATUS_COLORS[p.status] || '#64748B' }}>
                      {STATUS_LABELS[p.status] || p.status}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {p.progress || 0}%
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {p.paperCount || 0}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTimestamp(p.updatedAt)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onOpenProject(p.projectId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-cyan-400 hover:underline mr-3"
                      >
                        Open
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => onDeleteProject(p.projectId)}
                        title="Delete project"
                        aria-label={`Delete ${p.title}`}
                        className="text-slate-400 hover:text-red-500 transition-colors p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom grid: Active Workflows, Agent Activity Overview, Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Active Research Workflows
          </h3>
          {activeProjects.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No workflows currently active or awaiting revision.</p>
          ) : (
            <div className="space-y-3">
              {activeProjects.slice(0, 4).map((p) => (
                <button
                  key={p.projectId}
                  onClick={() => onOpenProject(p.projectId)}
                  className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-lg p-3 hover:border-blue-400 transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{p.title}</div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                    <span>Step: {p.currentStep || 'lead'}</span>
                    <span>{p.progress || 0}%</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Agent Activity Overview
          </h3>
          <div className="space-y-2.5 text-xs">
            {AGENTS_METADATA.map((agent) => {
              const count = activities.filter((a) => a.agentName.toLowerCase().includes(agent.shortName.toLowerCase())).length;
              return (
                <div key={agent.id} className="flex items-center justify-between">
                  <span className="text-slate-700 dark:text-slate-300 truncate">{agent.name}</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {count} {count === 1 ? 'run' : 'runs'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Recent Activities
          </h3>
          {activities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Workflow executions and report exports will appear here.</p>
          ) : (
            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {activities.slice(0, 8).map((act) => (
                <div key={act.logId} className="border-b border-slate-100 dark:border-slate-800/70 pb-2 last:border-0 text-xs">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {act.agentName} <span className="text-slate-400 font-normal">· {act.action}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {act.projectTitle || act.projectId} · {formatTimestamp(act.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
