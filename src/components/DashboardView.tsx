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
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Atom,
  BarChart3,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Cpu,
  Database,
  Dna,
  FileText,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  HeartPulse,
  Lightbulb,
  MessageSquare,
  Microscope,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  XCircle,
} from 'lucide-react';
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
  completed: '#0D9488',
  running: '#1D4ED8',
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

// Rich, distinct color palette for progress bars — dynamically generates unique color for any new bar
const PROGRESS_BAR_PALETTE = [
  '#3B82F6', // Royal Blue
  '#10B981', // Emerald
  '#8B5CF6', // Purple
  '#F59E0B', // Amber
  '#EC4899', // Pink
  '#06B6D4', // Cyan
  '#6366F1', // Indigo
  '#14B8A6', // Teal
  '#F97316', // Orange
  '#A855F7', // Violet
  '#0EA5E9', // Sky
  '#84CC16', // Lime
  '#E11D48', // Rose
  '#22C55E', // Green
  '#D946EF', // Fuchsia
  '#EAB308', // Gold
];

function getProgressBarColor(index: number): string {
  if (index < PROGRESS_BAR_PALETTE.length) {
    return PROGRESS_BAR_PALETTE[index];
  }
  // Golden ratio angle ensures every newly added bar gets its own unique, vibrant color
  const hue = Math.round((index * 137.508) % 360);
  return `hsl(${hue}, 76%, 52%)`;
}

const PROJECT_ICON_PASTELS = [
  'bg-rose-100/90 border-rose-200/80 text-rose-600 dark:bg-rose-500/15 dark:border-rose-400/25 dark:text-rose-300',
  'bg-violet-100/90 border-violet-200/80 text-violet-600 dark:bg-violet-500/15 dark:border-violet-400/25 dark:text-violet-300',
  'bg-emerald-100/90 border-emerald-200/80 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300',
  'bg-amber-100/90 border-amber-200/80 text-amber-600 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-300',
  'bg-sky-100/90 border-sky-200/80 text-sky-600 dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300',
];

function getProjectRowVisual(project: ResearchProject, index: number) {
  const haystack = `${project.title} ${project.domain}`.toLowerCase();
  let Icon = BookOpen;

  if (haystack.includes('sleep') || haystack.includes('student') || haystack.includes('academic') || haystack.includes('education')) {
    Icon = GraduationCap;
  } else if (haystack.includes('social') || haystack.includes('media') || haystack.includes('language') || haystack.includes('nlp')) {
    Icon = MessageSquare;
  } else if (haystack.includes('machine learning') || haystack.includes('tensorflow') || haystack.includes('neural') || haystack.includes('algorithm')) {
    Icon = Cpu;
  } else if (haystack.includes('artificial intelligence') || haystack.includes('ai ')) {
    Icon = Brain;
  } else if (haystack.includes('health') || haystack.includes('medical') || haystack.includes('clinical') || haystack.includes('cardio')) {
    Icon = index % 2 === 0 ? HeartPulse : FlaskConical;
  } else if (haystack.includes('bio') || haystack.includes('genomic') || haystack.includes('dna')) {
    Icon = Dna;
  } else if (haystack.includes('physics') || haystack.includes('quantum') || haystack.includes('energy') || haystack.includes('chem')) {
    Icon = Atom;
  } else if (haystack.includes('lab') || haystack.includes('experiment')) {
    Icon = Microscope;
  }

  return {
    Icon,
    boxClass: PROJECT_ICON_PASTELS[index % PROJECT_ICON_PASTELS.length],
  };
}

const DOMAIN_TAG_FALLBACK_PASTELS = [
  'bg-sky-100/85 border-sky-200 text-sky-800 dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-200',
  'bg-violet-100/85 border-violet-200 text-violet-800 dark:bg-violet-500/15 dark:border-violet-400/25 dark:text-violet-200',
  'bg-emerald-100/85 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-200',
  'bg-amber-100/85 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-200',
  'bg-rose-100/85 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-400/25 dark:text-rose-200',
];

function getDomainTagStyle(domain: string) {
  const lower = (domain || '').toLowerCase();

  if (lower.includes('biomedical') || lower.includes('medicine') || lower.includes('medical')) {
    return {
      Icon: Stethoscope,
      pillClass:
        'bg-sky-100/85 border-sky-200 text-sky-800 dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-200',
    };
  }
  if (lower.includes('health') || lower.includes('clinical') || lower.includes('neuro')) {
    return {
      Icon: HeartPulse,
      pillClass:
        'bg-emerald-100/85 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-200',
    };
  }
  if (lower.includes('ai') || lower.includes('intelligence') || lower.includes('machine') || lower.includes('ml') || lower.includes('data')) {
    return {
      Icon: Brain,
      pillClass:
        'bg-violet-100/85 border-violet-200 text-violet-800 dark:bg-violet-500/15 dark:border-violet-400/25 dark:text-violet-200',
    };
  }
  if (lower.includes('physics') || lower.includes('chem') || lower.includes('energy') || lower.includes('quantum') || lower.includes('material')) {
    return {
      Icon: Atom,
      pillClass:
        'bg-amber-100/85 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-200',
    };
  }
  if (lower.includes('education') || lower.includes('social') || lower.includes('psych')) {
    return {
      Icon: GraduationCap,
      pillClass:
        'bg-rose-100/85 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-400/25 dark:text-rose-200',
    };
  }

  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return {
    Icon: FlaskConical,
    pillClass: DOMAIN_TAG_FALLBACK_PASTELS[hash % DOMAIN_TAG_FALLBACK_PASTELS.length],
  };
}

function getStatusBadgeConfig(status: string) {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        Icon: CheckCircle2,
        pillClass:
          'bg-emerald-100/90 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-300',
        iconClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'running':
      return {
        label: 'Active',
        Icon: Play,
        pillClass:
          'bg-sky-100/90 border-sky-200 text-sky-800 dark:bg-sky-500/15 dark:border-sky-400/30 dark:text-sky-300',
        iconClass: 'text-[#1D4ED8] dark:text-sky-400',
      };
    case 'needs_revision':
      return {
        label: 'Needs Revision',
        Icon: AlertTriangle,
        pillClass:
          'bg-orange-100/90 border-orange-200 text-orange-800 dark:bg-orange-500/15 dark:border-orange-400/30 dark:text-orange-300',
        iconClass: 'text-orange-600 dark:text-orange-400',
      };
    case 'failed':
      return {
        label: 'Failed',
        Icon: XCircle,
        pillClass:
          'bg-rose-100/90 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-400/30 dark:text-rose-300',
        iconClass: 'text-rose-600 dark:text-rose-400',
      };
    case 'draft':
    default:
      return {
        label: STATUS_LABELS[status] || status,
        Icon: Clock,
        pillClass:
          'bg-amber-100/90 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-300',
        iconClass: 'text-amber-600 dark:text-amber-400',
      };
  }
}

const FILTER_PASTEL_IDLE: Record<string, string> = {
  all: 'bg-blue-50/90 border-blue-200/80 text-blue-700 hover:bg-blue-100/80 dark:bg-blue-500/10 dark:border-blue-400/25 dark:text-blue-300 dark:hover:bg-blue-500/20',
  running:
    'bg-emerald-50/90 border-emerald-200/80 text-emerald-700 hover:bg-emerald-100/80 dark:bg-emerald-500/10 dark:border-emerald-400/25 dark:text-emerald-300 dark:hover:bg-emerald-500/20',
  completed:
    'bg-violet-50/90 border-violet-200/80 text-violet-700 hover:bg-violet-100/80 dark:bg-violet-500/10 dark:border-violet-400/25 dark:text-violet-300 dark:hover:bg-violet-500/20',
  draft:
    'bg-amber-50/90 border-amber-200/80 text-amber-700 hover:bg-amber-100/80 dark:bg-amber-500/10 dark:border-amber-400/25 dark:text-amber-300 dark:hover:bg-amber-500/20',
  failed:
    'bg-rose-50/90 border-rose-200/80 text-rose-700 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:border-rose-400/25 dark:text-rose-300 dark:hover:bg-rose-500/20',
};

const AGENT_VISUAL_MAP: Record<
  string,
  {
    Icon: React.ComponentType<{ className?: string }>;
    iconBox: string;
    barColor: string;
    countBadge: string;
  }
> = {
  lead: {
    Icon: Compass,
    iconBox:
      'bg-indigo-100/90 border-indigo-200/80 text-indigo-600 dark:bg-indigo-500/15 dark:border-indigo-400/25 dark:text-indigo-300',
    barColor: '#4F46E5',
    countBadge:
      'bg-indigo-50/90 border-indigo-200/70 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-400/25 dark:text-indigo-300',
  },
  literature: {
    Icon: BookOpen,
    iconBox:
      'bg-blue-100/90 border-blue-200/80 text-blue-600 dark:bg-blue-500/15 dark:border-blue-400/25 dark:text-blue-300',
    barColor: '#1D4ED8',
    countBadge:
      'bg-blue-50/90 border-blue-200/70 text-blue-700 dark:bg-blue-500/15 dark:border-blue-400/25 dark:text-blue-300',
  },
  data: {
    Icon: Database,
    iconBox:
      'bg-cyan-100/90 border-cyan-200/80 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-400/25 dark:text-cyan-300',
    barColor: '#0891B2',
    countBadge:
      'bg-cyan-50/90 border-cyan-200/70 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-400/25 dark:text-cyan-300',
  },
  hypothesis: {
    Icon: Lightbulb,
    iconBox:
      'bg-violet-100/90 border-violet-200/80 text-violet-600 dark:bg-violet-500/15 dark:border-violet-400/25 dark:text-violet-300',
    barColor: '#7C3AED',
    countBadge:
      'bg-violet-50/90 border-violet-200/70 text-violet-700 dark:bg-violet-500/15 dark:border-violet-400/25 dark:text-violet-300',
  },
  experiment: {
    Icon: FlaskConical,
    iconBox:
      'bg-emerald-100/90 border-emerald-200/80 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300',
    barColor: '#0D9488',
    countBadge:
      'bg-emerald-50/90 border-emerald-200/70 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300',
  },
  critic: {
    Icon: ShieldCheck,
    iconBox:
      'bg-amber-100/90 border-amber-200/80 text-amber-600 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-300',
    barColor: '#D97706',
    countBadge:
      'bg-amber-50/90 border-amber-200/70 text-amber-700 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-300',
  },
  report: {
    Icon: FileText,
    iconBox:
      'bg-teal-100/90 border-teal-200/80 text-teal-600 dark:bg-teal-500/15 dark:border-teal-400/25 dark:text-teal-300',
    barColor: '#047857',
    countBadge:
      'bg-teal-50/90 border-teal-200/70 text-teal-700 dark:bg-teal-500/15 dark:border-teal-400/25 dark:text-teal-300',
  },
};

function getAgentVisualByName(agentName: string) {
  const lower = (agentName || '').toLowerCase();
  const matched = AGENTS_METADATA.find(
    (m) => lower.includes(m.shortName.toLowerCase()) || lower.includes(m.id.toLowerCase())
  );
  return AGENT_VISUAL_MAP[matched?.id || 'lead'] || AGENT_VISUAL_MAP.lead;
}

function getActivityStatusStyle(status: ActivityLog['status']) {
  switch (status) {
    case 'success':
      return {
        label: 'Done',
        badge:
          'bg-emerald-50 border-emerald-200/80 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-400/25 dark:text-emerald-300',
        dot: 'bg-emerald-500',
      };
    case 'warning':
      return {
        label: 'Review',
        badge:
          'bg-amber-50 border-amber-200/80 text-amber-700 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-300',
        dot: 'bg-amber-500',
      };
    case 'error':
      return {
        label: 'Error',
        badge:
          'bg-rose-50 border-rose-200/80 text-rose-700 dark:bg-rose-500/15 dark:border-rose-400/25 dark:text-rose-300',
        dot: 'bg-rose-500',
      };
    case 'info':
    default:
      return {
        label: 'Step',
        badge:
          'bg-sky-50 border-sky-200/80 text-sky-700 dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300',
        dot: 'bg-[#1D4ED8] dark:bg-[#38BDF8]',
      };
  }
}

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
  const [statusScope, setStatusScope] = useState<'all' | 'completed' | 'active' | 'draft' | 'failed'>('all');
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);

  // All KPI statistics strictly derived from saved Firestore records
  const stats = useMemo(() => {
    const total = projects.length;
    const active = projects.filter((p) => p.status === 'running' || p.status === 'needs_revision').length;
    const completed = projects.filter((p) => p.status === 'completed').length;
    const draft = projects.filter((p) => p.status === 'draft').length;
    const failed = projects.filter((p) => p.status === 'failed').length;
    const papers = projects.reduce((sum, p) => sum + (Number(p.paperCount) || 0), 0);
    const reports = projects.filter((p) => p.reportGenerated).length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const avgProgress =
      total > 0 ? Math.round(projects.reduce((sum, p) => sum + (Number(p.progress) || 0), 0) / total) : 0;
    return { total, active, completed, draft, failed, papers, reports, completionRate, avgProgress };
  }, [projects]);

  const statusSummaryRows = useMemo(() => {
    const rows: {
      key: 'completed' | 'active' | 'draft' | 'failed';
      label: string;
      count: number;
      color: string;
      dotClass: string;
      gradientId: string;
    }[] = [
      {
        key: 'completed',
        label: 'Completed',
        count: stats.completed,
        color: '#0D9488',
        dotClass: 'bg-emerald-500',
        gradientId: 'rf-donut-completed',
      },
      {
        key: 'active' as const,
        label: 'Active',
        count: stats.active,
        color: '#1D4ED8',
        dotClass: 'bg-blue-600',
        gradientId: 'rf-donut-active',
      },
      {
        key: 'failed' as const,
        label: 'Failed',
        count: stats.failed,
        color: '#DC2626',
        dotClass: 'bg-rose-500',
        gradientId: 'rf-donut-failed',
      },
    ];
    if (stats.draft > 0) {
      rows.splice(2, 0, {
        key: 'draft' as const,
        label: 'Draft',
        count: stats.draft,
        color: '#64748B',
        dotClass: 'bg-slate-400',
        gradientId: 'rf-donut-draft',
      });
    }
    return rows;
  }, [stats.completed, stats.active, stats.failed, stats.draft]);

  const statusDistribution = useMemo(() => {
    return statusSummaryRows
      .filter((row) => row.count > 0)
      .map((row) => ({
        name: row.label,
        status: row.key,
        value: row.count,
        color: row.color,
        gradientId: row.gradientId,
      }));
  }, [statusSummaryRows]);

  const progressData = useMemo(() => {
    return projects.map((p) => ({
      name: p.title.length > 15 ? `${p.title.slice(0, 15)}…` : p.title,
      fullTitle: p.title,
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
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2747] dark:text-white">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Monitor multi-agent research workflows, retrieved literature, and generated reports saved in your account.
          </p>
        </div>
        <button
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Quick Create Research
        </button>
      </div>

      {/* 6 Statistics Cards (Strict database records) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          {
            label: 'Total Projects',
            value: stats.total,
            icon: FolderKanban,
            cardClass:
              'bg-gradient-to-br from-purple-600 via-violet-600 to-indigo-700 border-purple-400/35 shadow-[0_8px_24px_-6px_rgba(147,51,234,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(147,51,234,0.65)]',
            orbClass: 'bg-fuchsia-300/25',
          },
          {
            label: 'Active Projects',
            value: stats.active,
            icon: Activity,
            cardClass:
              'bg-gradient-to-br from-blue-600 via-blue-500 to-cyan-500 border-blue-300/35 shadow-[0_8px_24px_-6px_rgba(37,99,235,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(37,99,235,0.65)]',
            orbClass: 'bg-cyan-200/25',
          },
          {
            label: 'Completed',
            value: stats.completed,
            icon: CheckCircle2,
            cardClass:
              'bg-gradient-to-br from-emerald-600 via-green-600 to-teal-500 border-emerald-300/35 shadow-[0_8px_24px_-6px_rgba(16,185,129,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(16,185,129,0.65)]',
            orbClass: 'bg-emerald-200/25',
          },
          {
            label: 'Failed Workflows',
            value: stats.failed,
            icon: AlertTriangle,
            cardClass:
              'bg-gradient-to-br from-red-600 via-rose-600 to-red-700 border-red-300/35 shadow-[0_8px_24px_-6px_rgba(220,38,38,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(220,38,38,0.65)]',
            orbClass: 'bg-rose-200/25',
          },
          {
            label: 'Research Papers',
            value: stats.papers,
            icon: BookOpen,
            cardClass:
              'bg-gradient-to-br from-pink-600 via-fuchsia-500 to-rose-500 border-pink-300/35 shadow-[0_8px_24px_-6px_rgba(236,72,153,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(236,72,153,0.65)]',
            orbClass: 'bg-pink-200/25',
          },
          {
            label: 'Reports Generated',
            value: stats.reports,
            icon: FileText,
            cardClass:
              'bg-gradient-to-br from-orange-500 via-amber-500 to-orange-600 border-orange-300/40 shadow-[0_8px_24px_-6px_rgba(249,115,22,0.42)] hover:shadow-[0_14px_30px_-4px_rgba(249,115,22,0.65)]',
            orbClass: 'bg-amber-200/30',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`group relative overflow-hidden rounded-2xl border p-4 sm:p-5 text-white transition-all duration-300 ease-out hover:-translate-y-1 ${kpi.cardClass}`}
            >
              {/* Subtle ambient inner glow orb */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full blur-xl opacity-70 transition-opacity duration-300 group-hover:opacity-100 ${kpi.orbClass}`}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-white/90 truncate drop-shadow-xs">
                  {kpi.label}
                </span>
                <span className="w-7 h-7 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0 backdrop-blur-xs transition-transform duration-300 group-hover:scale-110">
                  <Icon className="w-3.5 h-3.5 text-white" />
                </span>
              </div>
              <div className="relative z-10 font-mono text-2xl sm:text-[1.7rem] font-bold text-white mt-2.5 tabular-nums drop-shadow-xs">
                {loading ? '—' : kpi.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Section: Research Progress & Project Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-12 bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-[#0F2747] dark:text-white">
              Research Progress Overview
            </h2>
            <span className="text-xs font-mono text-[#0891B2] dark:text-[#38BDF8] font-medium">Workflow Completion %</span>
          </div>
          {progressData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              Create your first research project to visualize live workflow completion.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={progressData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    wrapperStyle={{ outline: 'none', zIndex: 30 }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '10px',
                      boxShadow: '0 10px 25px -5px rgba(15, 39, 71, 0.14)',
                      color: '#0F172A',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      padding: '10px 14px',
                    }}
                    itemStyle={{
                      color: '#0F172A',
                      fontWeight: 600,
                    }}
                    labelStyle={{
                      color: '#0F172A',
                      fontWeight: 700,
                      marginBottom: '4px',
                    }}
                    formatter={(value: unknown) => [`${value}%`, 'Completion']}
                    labelFormatter={(_label, payload) =>
                      String((payload?.[0]?.payload as { fullTitle?: string } | undefined)?.fullTitle || _label)
                    }
                  />
                  <Bar dataKey="progress" name="Completion %" maxBarSize={54} radius={[6, 6, 0, 0]}>
                    {progressData.map((_, index) => (
                      <Cell key={`bar-cell-${index}`} fill={getProgressBarColor(index)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Project Status Distribution Card */}
        <div className="lg:col-span-12 relative overflow-hidden bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl p-5 sm:p-6 shadow-xs">
          {/* Subtle decorative bottom wave accent */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-20 opacity-45 dark:opacity-15"
          >
            <defs>
              <linearGradient id="rf-status-wave-left" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.16" />
                <stop offset="50%" stopColor="#0891B2" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#0D9488" stopOpacity="0.18" />
              </linearGradient>
            </defs>
            <path
              d="M0,76 C220,24 410,108 660,72 C890,38 1040,18 1200,56 L1200,120 L0,120 Z"
              fill="url(#rf-status-wave-left)"
            />
          </svg>

          {/* Header */}
          <div className="relative z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]/80 dark:border-[#1E293B]">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-[#1D4ED8]/15 border border-blue-100 dark:border-[#38BDF8]/25 flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5 text-[#1D4ED8] dark:text-[#38BDF8]" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-[#0F2747] dark:text-white">
                  Project Status Distribution
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Overview of project completion status
                </p>
              </div>
            </div>

            {/* Scope selector dropdown */}
            <div className="relative self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setStatusMenuOpen((open) => !open)}
                aria-expanded={statusMenuOpen}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold bg-emerald-50/90 dark:bg-emerald-950/40 text-[#0F2747] dark:text-slate-100 border border-emerald-200/80 dark:border-emerald-700/40 hover:border-emerald-300 dark:hover:border-emerald-600 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
              >
                <Check className="w-3.5 h-3.5 text-[#0D9488] dark:text-emerald-400" />
                <span>
                  {statusScope === 'all'
                    ? 'All Projects'
                    : statusSummaryRows.find((r) => r.key === statusScope)?.label || 'All Projects'}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 transition-transform ${statusMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {statusMenuOpen && (
                <>
                  <div
                    aria-hidden="true"
                    className="fixed inset-0 z-20"
                    onClick={() => setStatusMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-44 rounded-xl bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] shadow-lg py-1.5 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusScope('all');
                        setStatusMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium transition-colors ${
                        statusScope === 'all'
                          ? 'text-[#1D4ED8] dark:text-[#38BDF8] bg-blue-50/70 dark:bg-[#1D4ED8]/15'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span>All Projects</span>
                      <span className="font-mono tabular-nums">{stats.total}</span>
                    </button>
                    {statusSummaryRows.map((row) => (
                      <button
                        key={row.key}
                        type="button"
                        onClick={() => {
                          setStatusScope(row.key);
                          setStatusMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium transition-colors ${
                          statusScope === row.key
                            ? 'text-[#1D4ED8] dark:text-[#38BDF8] bg-blue-50/70 dark:bg-[#1D4ED8]/15'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${row.dotClass}`} />
                          <span>{row.label}</span>
                        </span>
                        <span className="font-mono tabular-nums">{row.count}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {projects.length === 0 ? (
            <div className="relative z-10 py-10 flex flex-col items-center justify-center text-center gap-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No saved projects yet. Create a research project to see live status distribution.
              </p>
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Research
              </button>
            </div>
          ) : (
            <div className="relative z-10 pt-5 grid grid-cols-1 md:grid-cols-12 items-center gap-6">
              {/* Left Zone: Status Summary Cards */}
              <div className="md:col-span-4 space-y-2.5">
                {statusSummaryRows.map((row) => {
                  const pct = stats.total > 0 ? Math.round((row.count / stats.total) * 100) : 0;
                  const isFocused = statusScope === row.key;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setStatusScope((prev) => (prev === row.key ? 'all' : row.key))}
                      className={`w-full text-left rounded-xl px-4 py-3 border transition-all ${
                        isFocused
                          ? 'bg-blue-50/80 dark:bg-[#1D4ED8]/15 border-[#1D4ED8]/50 dark:border-[#38BDF8]/50 shadow-xs'
                          : 'bg-[#F8FAFC]/95 dark:bg-[#060911]/70 border-[#E2E8F0] dark:border-[#1E293B] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-3 min-w-0">
                          <span className={`w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs ${row.dotClass}`} />
                          <span className="text-sm font-semibold text-[#0F2747] dark:text-slate-100 truncate">
                            {row.label}
                          </span>
                        </span>
                        <span className="flex items-baseline gap-2 shrink-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {pct}%
                          </span>
                          <span className="font-display text-base font-bold tabular-nums text-[#0F2747] dark:text-white">
                            {row.count}
                          </span>
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/75 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: row.color }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Center Zone: Centered Donut Chart with Total & Share */}
              <div className="md:col-span-4 flex flex-col items-center justify-center">
                <div className="relative w-52 h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <defs>
                        <linearGradient id="rf-donut-completed" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#10B981" />
                          <stop offset="55%" stopColor="#0D9488" />
                          <stop offset="100%" stopColor="#0891B2" />
                        </linearGradient>
                        <linearGradient id="rf-donut-active" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#2563EB" />
                          <stop offset="100%" stopColor="#38BDF8" />
                        </linearGradient>
                        <linearGradient id="rf-donut-draft" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#64748B" />
                          <stop offset="100%" stopColor="#94A3B8" />
                        </linearGradient>
                        <linearGradient id="rf-donut-failed" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#DC2626" />
                          <stop offset="100%" stopColor="#F43F5E" />
                        </linearGradient>
                      </defs>
                      <Pie
                        data={statusDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={88}
                        paddingAngle={statusDistribution.length > 1 ? 3 : 0}
                        startAngle={90}
                        endAngle={-270}
                        stroke="none"
                      >
                        {statusDistribution.map((entry) => {
                          const dimmed = statusScope !== 'all' && statusScope !== entry.status;
                          return (
                            <Cell
                              key={entry.status}
                              fill={`url(#${entry.gradientId})`}
                              fillOpacity={dimmed ? 0.22 : 1}
                              className="cursor-pointer transition-opacity duration-200"
                              onClick={() =>
                                setStatusScope((prev) =>
                                  prev === entry.status
                                    ? 'all'
                                    : (entry.status as 'completed' | 'active' | 'draft' | 'failed')
                                )
                              }
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip
                        wrapperStyle={{ outline: 'none', zIndex: 30 }}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E2E8F0',
                          borderRadius: '10px',
                          boxShadow: '0 10px 25px -5px rgba(15, 39, 71, 0.14)',
                          color: '#0F172A',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          padding: '10px 14px',
                        }}
                        itemStyle={{
                          color: '#0F172A',
                          fontWeight: 600,
                        }}
                        labelStyle={{
                          color: '#0F172A',
                          fontWeight: 700,
                          marginBottom: '4px',
                        }}
                        formatter={(value: unknown, name: unknown) => {
                          const count = Number(value) || 0;
                          const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
                          return [`${count} (${pct}%)`, String(name)];
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* Center Donut Readout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                    <span className="font-display text-3xl font-bold text-[#0F2747] dark:text-white tabular-nums leading-none">
                      {statusScope === 'all'
                        ? stats.total
                        : statusSummaryRows.find((r) => r.key === statusScope)?.count ?? 0}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                      {statusScope === 'all'
                        ? 'Total Projects'
                        : `${statusSummaryRows.find((r) => r.key === statusScope)?.label || ''} Projects`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Zone: Completion Percentage & Subtle Decorative Ascending Bars */}
              <div className="md:col-span-4 flex flex-col justify-between gap-5 rounded-xl bg-[#F8FAFC]/85 dark:bg-[#060911]/60 border border-[#E2E8F0] dark:border-[#1E293B] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Completion Rate
                    </div>
                    <div className="font-display text-3xl font-bold text-[#0F2747] dark:text-white tabular-nums mt-1">
                      {stats.completionRate}%
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {stats.completed} of {stats.total} {stats.total === 1 ? 'project' : 'projects'} completed
                    </div>
                  </div>

                  {/* Subtle decorative ascending bars inspired by reference design */}
                  <div aria-hidden="true" className="flex items-end gap-2 pt-1 shrink-0">
                    <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-t from-[#1D4ED8]/30 to-[#38BDF8]/45 dark:from-[#1D4ED8]/35 dark:to-[#38BDF8]/55" />
                    <span className="w-3.5 h-7 rounded-full bg-gradient-to-t from-[#1D4ED8]/25 to-[#38BDF8]/45 dark:from-[#1D4ED8]/35 dark:to-[#38BDF8]/55" />
                    <span className="w-3.5 h-11 rounded-full bg-gradient-to-t from-[#0891B2]/25 to-[#0D9488]/45 dark:from-[#0891B2]/35 dark:to-[#2DD4BF]/55" />
                    <span className="w-3.5 h-14 rounded-full bg-gradient-to-t from-[#0D9488]/30 to-[#10B981]/50 dark:from-[#0D9488]/40 dark:to-[#34D399]/60" />
                  </div>
                </div>

                {/* Overall completion & average workflow progress bars */}
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Completion Ratio</span>
                      <span className="font-mono font-semibold text-[#0D9488] dark:text-emerald-400 tabular-nums">
                        {stats.completionRate}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#1D4ED8] via-[#0891B2] to-[#0D9488] transition-all duration-500"
                        style={{ width: `${stats.completionRate}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Avg. Workflow Progress</span>
                      <span className="font-mono font-semibold text-[#1D4ED8] dark:text-[#38BDF8] tabular-nums">
                        {stats.avgProgress}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8] transition-all duration-500"
                        style={{ width: `${stats.avgProgress}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Research Projects Table */}
      <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-hidden shadow-xs">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-[#1D4ED8]/15 border border-blue-100 dark:border-[#38BDF8]/25 flex items-center justify-center shrink-0">
              <FolderKanban className="w-4 h-4 text-[#1D4ED8] dark:text-[#38BDF8]" />
            </span>
            <h2 className="font-display text-base font-semibold text-[#0F2747] dark:text-white">
              Research Projects
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title or domain..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-full text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['all', 'running', 'completed', 'draft', 'failed'].map((key) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-all whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white shadow-xs'
                      : FILTER_PASTEL_IDLE[key] ||
                        'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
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
              <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800/50 rounded-md animate-pulse" />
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
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold rounded-lg transition-colors"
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
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#060911]/40">
                  <th className="py-3 px-5 font-medium">Project</th>
                  <th className="py-3 px-4 font-medium">Domain / Type</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Progress</th>
                  <th className="py-3 px-4 font-medium text-right">Papers</th>
                  <th className="py-3 px-4 font-medium">Updated</th>
                  <th className="py-3 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                {filteredProjects.map((p, index) => {
                  const rowVisual = getProjectRowVisual(p, index);
                  const ProjectIcon = rowVisual.Icon;
                  const domainTag = getDomainTagStyle(p.domain);
                  const DomainIcon = domainTag.Icon;
                  const statusBadge = getStatusBadgeConfig(p.status);
                  const StatusIcon = statusBadge.Icon;

                  return (
                    <tr
                      key={p.projectId}
                      onClick={() => onOpenProject(p.projectId)}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3.5">
                          <span
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${rowVisual.boxClass}`}
                          >
                            <ProjectIcon className="w-4.5 h-4.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#0F2747] dark:text-white max-w-xs truncate">
                              {p.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate mt-0.5">
                              {p.researchQuestion}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${domainTag.pillClass}`}
                        >
                          <DomainIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{p.domain}</span>
                        </span>
                        {p.researchType && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 pl-1">
                            {p.researchType}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${statusBadge.pillClass}`}
                        >
                          <StatusIcon className={`w-3.5 h-3.5 shrink-0 ${statusBadge.iconClass}`} />
                          <span>{statusBadge.label}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {p.progress || 0}%
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {p.paperCount || 0}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatTimestamp(p.updatedAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => onOpenProject(p.projectId)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] dark:text-[#38BDF8] hover:underline mr-3"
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom grid: Active Workflows, Agent Activity Overview, Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Card 1: Active Research Workflows */}
        <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]/80 dark:border-[#1E293B]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-[#1D4ED8]/15 border border-blue-100 dark:border-[#38BDF8]/25 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#38BDF8]" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-[#0F2747] dark:text-white truncate">
                  Active Research Workflows
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Live pipeline runs & revisions
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                activeProjects.length > 0
                  ? 'bg-sky-50 border-sky-200/80 text-[#1D4ED8] dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300'
                  : 'bg-slate-50 border-slate-200/80 text-slate-600 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              {activeProjects.length} active
            </span>
          </div>

          <div className="pt-4 flex-1 flex flex-col">
            {activeProjects.length === 0 ? (
              <div className="flex-1 rounded-xl bg-gradient-to-br from-[#F8FAFC] via-blue-50/40 to-sky-50/50 dark:from-[#060911]/80 dark:via-[#0B1220] dark:to-[#0D1628] border border-[#E2E8F0] dark:border-[#1E293B] p-4 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-xl bg-emerald-100/80 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/25 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-[#0F2747] dark:text-white">
                      All Workflows Idle
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      No workflows currently active or awaiting revision.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E2E8F0]/80 dark:border-[#1E293B]">
                  <div className="rounded-lg bg-white/90 dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] px-2.5 py-2 text-center">
                    <div className="font-mono text-sm font-bold text-[#0D9488] dark:text-emerald-400 tabular-nums">
                      {stats.completed}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Completed
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/90 dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] px-2.5 py-2 text-center">
                    <div className="font-mono text-sm font-bold text-[#1D4ED8] dark:text-[#38BDF8] tabular-nums">
                      {stats.draft}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Draft
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/90 dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] px-2.5 py-2 text-center">
                    <div className="font-mono text-sm font-bold text-[#0F2747] dark:text-white tabular-nums">
                      {stats.total}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Total
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeProjects.slice(0, 4).map((p) => {
                  const isRevision = p.status === 'needs_revision';
                  const stepMeta = AGENTS_METADATA.find((m) => m.id === (p.currentStep || 'lead'));
                  const stepVisual = AGENT_VISUAL_MAP[stepMeta?.id || 'lead'] || AGENT_VISUAL_MAP.lead;
                  const StepIcon = stepVisual.Icon;
                  const pct = p.progress || 0;

                  return (
                    <button
                      key={p.projectId}
                      onClick={() => onOpenProject(p.projectId)}
                      className="group w-full text-left border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-3 hover:border-[#1D4ED8]/60 dark:hover:border-[#38BDF8]/60 hover:shadow-xs transition-all bg-[#F8FAFC]/90 dark:bg-[#060911]/70"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${stepVisual.iconBox}`}
                          >
                            <StepIcon className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F2747] dark:text-white truncate group-hover:text-[#1D4ED8] dark:group-hover:text-[#38BDF8] transition-colors">
                              {p.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              <span
                                className={`inline-block w-1.5 h-1.5 rounded-full ${
                                  isRevision ? 'bg-amber-500' : 'bg-[#1D4ED8] dark:bg-[#38BDF8]'
                                }`}
                              />
                              <span className="truncate">
                                {isRevision ? 'Needs revision' : `Step: ${stepMeta?.shortName || p.currentStep || 'lead'}`}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                            isRevision
                              ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-400/25 dark:text-amber-300'
                              : 'bg-sky-50 border-sky-200 text-[#1D4ED8] dark:bg-sky-500/15 dark:border-sky-400/25 dark:text-sky-300'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isRevision
                              ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                              : 'bg-gradient-to-r from-[#1D4ED8] to-[#0891B2]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Agent Activity Overview */}
        <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]/80 dark:border-[#1E293B]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-100 dark:border-sky-400/25 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4 text-[#0891B2] dark:text-[#38BDF8]" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-[#0F2747] dark:text-white truncate">
                  Agent Activity Overview
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Execution counts by specialist
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full border bg-blue-50/90 border-blue-200/70 text-[#1D4ED8] dark:bg-[#1D4ED8]/15 dark:border-[#38BDF8]/25 dark:text-[#38BDF8] text-[11px] font-mono font-semibold tabular-nums shrink-0">
              {activities.length} runs
            </span>
          </div>

          {(() => {
            const agentCounts = AGENTS_METADATA.map((agent) => ({
              agent,
              count: activities.filter((a) =>
                a.agentName.toLowerCase().includes(agent.shortName.toLowerCase())
              ).length,
            }));
            const maxAgentRuns = Math.max(1, ...agentCounts.map((item) => item.count));

            return (
              <div className="pt-3.5 space-y-2 flex-1">
                {agentCounts.map(({ agent, count }) => {
                  const visual = AGENT_VISUAL_MAP[agent.id] || AGENT_VISUAL_MAP.lead;
                  const AgentIcon = visual.Icon;
                  const barPct = count > 0 ? Math.max(8, Math.round((count / maxAgentRuns) * 100)) : 0;

                  return (
                    <div
                      key={agent.id}
                      className="flex items-center gap-3 rounded-xl px-2.5 py-1.5 bg-[#F8FAFC]/80 dark:bg-[#060911]/55 border border-[#E2E8F0]/75 dark:border-[#1E293B]/80"
                    >
                      <span
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${visual.iconBox}`}
                      >
                        <AgentIcon className="w-3.5 h-3.5" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#0F2747] dark:text-slate-200 truncate">
                            {agent.name}
                          </span>
                        </div>
                        <div className="mt-1 h-1 w-full rounded-full bg-slate-200/75 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${barPct}%`, backgroundColor: visual.barColor }}
                          />
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                          count > 0
                            ? visual.countBadge
                            : 'bg-slate-50 border-slate-200/80 text-slate-500 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-400'
                        }`}
                      >
                        {count} {count === 1 ? 'run' : 'runs'}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Card 3: Recent Activities */}
        <div className="bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-2xl p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]/80 dark:border-[#1E293B]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-100 dark:border-teal-400/25 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-[#0D9488] dark:text-teal-300" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-semibold text-[#0F2747] dark:text-white truncate">
                  Recent Activities
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Chronological event timeline
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full border bg-teal-50/90 border-teal-200/70 text-[#0D9488] dark:bg-teal-500/15 dark:border-teal-400/25 dark:text-teal-300 text-[11px] font-mono font-semibold tabular-nums shrink-0">
              {activities.length} events
            </span>
          </div>

          <div className="pt-4 flex-1 flex flex-col">
            {activities.length === 0 ? (
              <div className="flex-1 rounded-xl bg-[#F8FAFC] dark:bg-[#060911]/70 border border-[#E2E8F0] dark:border-[#1E293B] p-4 flex flex-col items-center justify-center text-center gap-2">
                <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-[#1D4ED8]/15 border border-blue-100 dark:border-[#38BDF8]/25 flex items-center justify-center">
                  <Clock className="w-4 h-4 text-[#1D4ED8] dark:text-[#38BDF8]" />
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[22ch]">
                  Workflow executions and report exports will appear here.
                </p>
              </div>
            ) : (
              <div className="relative space-y-3 max-h-72 overflow-y-auto pr-1.5">
                {activities.slice(0, 8).map((act, idx, arr) => {
                  const agentVisual = getAgentVisualByName(act.agentName);
                  const AgentIcon = agentVisual.Icon;
                  const statusStyle = getActivityStatusStyle(act.status);
                  const isLast = idx === arr.length - 1;

                  return (
                    <div key={act.logId} className="relative flex gap-3">
                      {/* Timeline rail & agent icon node */}
                      <div className="relative flex flex-col items-center shrink-0">
                        <span
                          className={`relative z-10 w-7 h-7 rounded-full border flex items-center justify-center shadow-2xs ${agentVisual.iconBox}`}
                        >
                          <AgentIcon className="w-3.5 h-3.5" />
                        </span>
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className="w-px flex-1 bg-slate-200 dark:bg-slate-800 mt-1"
                          />
                        )}
                      </div>

                      {/* Timeline entry card */}
                      <div className="flex-1 min-w-0 rounded-xl bg-[#F8FAFC]/85 dark:bg-[#060911]/60 border border-[#E2E8F0]/85 dark:border-[#1E293B] px-3 py-2 mb-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F2747] dark:text-white truncate">
                            {act.agentName}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${statusStyle.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
                            {statusStyle.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug line-clamp-2">
                          {act.action}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                          <span className="truncate font-medium">
                            {act.projectTitle || act.projectId}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-[10px]">
                            {formatTimestamp(act.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
