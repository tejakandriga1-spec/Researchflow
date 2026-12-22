import React, { useCallback, useEffect, useState } from 'react';
import {
  FilePlus2,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  PlayCircle,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CinematicIntro } from './components/CinematicIntro';
import { LandingPage } from './components/LandingPage';
import { AuthPages, AuthViewMode } from './components/AuthPages';
import { DashboardView } from './components/DashboardView';
import { CreateResearchFormData, CreateResearchView } from './components/CreateResearchView';
import { ResearchWorkspace } from './components/ResearchWorkspace';
import { SettingsView } from './components/SettingsView';
import {
  createResearchProject,
  deleteResearchProject,
  generateSafeId,
  listUserActivity,
  listUserProjects,
  logActivity,
  saveProjectArtifact,
} from './firebase/researchStore';
import { ActivityLog, DatasetStore, ResearchProject } from './types/research';

type AppRoute = 'dashboard' | 'create' | 'workspace' | 'settings';

function ResearchFlowApp() {
  const { user, profile, authReady, logout, resendVerification } = useAuth();

  // Cinematic intro shows on first open in a browser session before landing/login
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('rf_intro_seen') !== '1';
    } catch {
      return true;
    }
  });

  const [publicView, setPublicView] = useState<'landing' | AuthViewMode>('landing');
  const [appRoute, setAppRoute] = useState<AppRoute>('dashboard');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rf_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [pendingDataset, setPendingDataset] = useState<DatasetStore | null>(null);
  const [autoStartWorkspace, setAutoStartWorkspace] = useState(false);
  const [verifyNoticeSent, setVerifyNoticeSent] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('rf_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const finishIntro = () => {
    try {
      sessionStorage.setItem('rf_intro_seen', '1');
    } catch {
      // ignore storage errors
    }
    setShowIntro(false);
  };

  const replayIntro = () => {
    setShowIntro(true);
  };

  const loadWorkspaceData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [projList, actList] = await Promise.all([listUserProjects(uid), listUserActivity(uid)]);
      setProjects(projList);
      setActivities(actList);
    } catch (err) {
      console.error('Failed loading dashboard data:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      loadWorkspaceData(user.uid);
    } else if (authReady && !user) {
      setProjects([]);
      setActivities([]);
      setSelectedProjectId(null);
      setAppRoute('dashboard');
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleSaveResearch = async (form: CreateResearchFormData, startImmediately: boolean) => {
    if (!user) return;
    const projectId = generateSafeId('rf');
    const created = await createResearchProject({
      projectId,
      ownerId: user.uid,
      title: form.title,
      domain: form.domain,
      subdomain: form.subdomain,
      researchQuestion: form.researchQuestion,
      description: form.description,
      objectives: form.objectives,
      researchType: form.researchType,
      researchApproach: form.researchApproach,
      llmProvider: form.llmProvider,
      status: startImmediately ? 'running' : 'draft',
      currentStep: startImmediately ? 'lead' : 'draft',
      hasDataset: Boolean(form.dataset),
      datasetName: form.dataset?.fileName || '',
      datasetRowCount: form.dataset?.rowCount || 0,
      datasetColCount: form.dataset?.colCount || 0,
    });

    if (form.dataset) {
      await saveProjectArtifact(
        projectId,
        user.uid,
        'dataset',
        'completed',
        form.dataset.fileName,
        form.dataset as unknown as Record<string, unknown>
      );
    }

    await logActivity(
      user.uid,
      projectId,
      created.title,
      'Workspace',
      startImmediately ? 'Created project & started workflow' : 'Saved research draft',
      'info'
    );

    setProjects((prev) => [created, ...prev]);
    setPendingDataset(form.dataset);
    setSelectedProjectId(projectId);
    setAutoStartWorkspace(startImmediately);
    setAppRoute('workspace');
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!user) return;
    await deleteResearchProject(projectId, user.uid);
    setProjects((prev) => prev.filter((p) => p.projectId !== projectId));
    if (selectedProjectId === projectId) {
      setSelectedProjectId(null);
      setAppRoute('dashboard');
    }
  };

  const handleLogout = async () => {
    await logout();
    setPublicView('landing');
  };

  const selectedProject = projects.find((p) => p.projectId === selectedProjectId) || null;

  // Loading auth gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#060911] text-slate-300 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
        Initializing ResearchFlow AI…
      </div>
    );
  }

  // First-visit cinematic intro animation before landing or login
  if (showIntro && !user) {
    return <CinematicIntro onComplete={finishIntro} />;
  }

  // Unauthenticated public flow: Landing Page + Auth Pages
  if (!user) {
    if (publicView === 'landing') {
      return (
        <LandingPage
          onNavigateAuth={(mode) => setPublicView(mode)}
          onReplayIntro={replayIntro}
        />
      );
    }
    return (
      <AuthPages
        mode={publicView}
        onChangeMode={(mode) => setPublicView(mode)}
        onBackHome={() => setPublicView('landing')}
      />
    );
  }

  // Replay intro overlay even when signed in if triggered
  if (showIntro) {
    return <CinematicIntro onComplete={finishIntro} />;
  }

  const displayName = profile?.fullName || user.displayName || user.email?.split('@')[0] || 'Researcher';
  const navItems: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'create', label: 'Create Research', icon: FilePlus2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#060911] text-slate-900 dark:text-slate-100">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] no-print">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={() => setAppRoute('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            ResearchFlow AI
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setAutoStartWorkspace(false);
                setAppRoute(id);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                appRoute === id
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-cyan-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </button>
          ))}
          <button
            onClick={replayIntro}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <PlayCircle className="w-4 h-4 shrink-0" />
            Watch Intro
          </button>
        </nav>

        {/* User Profile Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-3">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white font-display font-semibold text-xs flex items-center justify-center shrink-0">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{displayName}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {darkMode ? 'Light' : 'Dark'}
            </button>
            <button
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-500/40 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="lg:hidden h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] no-print">
          <span className="font-display text-base font-bold text-slate-900 dark:text-white">ResearchFlow AI</span>
          <button onClick={() => setMobileMenuOpen((v) => !v)} className="p-2 text-slate-600 dark:text-slate-300">
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-4 space-y-2 no-print">
            {navItems.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setAppRoute(id);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
            <div className="flex gap-2 pt-2">
              <button onClick={() => setDarkMode((d) => !d)} className="flex-1 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg">
                {darkMode ? 'Light Mode' : 'Dark Mode'}
              </button>
              <button onClick={handleLogout} className="flex-1 py-2 text-xs border border-red-300 dark:border-red-500/40 text-red-600 dark:text-red-400 rounded-lg">
                Log out
              </button>
            </div>
          </div>
        )}

        {/* Email verification notice for newly created password accounts */}
        {user.email && !user.emailVerified && user.providerData.some((p) => p.providerId === 'password') && (
          <div className="px-6 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 no-print">
            <span>Please verify your email address ({user.email}) using the link sent to your inbox.</span>
            <button
              onClick={async () => {
                await resendVerification().catch(() => undefined);
                setVerifyNoticeSent(true);
              }}
              className="font-semibold underline"
            >
              {verifyNoticeSent ? 'Verification email sent' : 'Resend link'}
            </button>
          </div>
        )}

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto">
          {appRoute === 'dashboard' && (
            <DashboardView
              userName={displayName}
              projects={projects}
              activities={activities}
              loading={loadingData}
              onCreateNew={() => setAppRoute('create')}
              onOpenProject={(id) => {
                setSelectedProjectId(id);
                setPendingDataset(null);
                setAutoStartWorkspace(false);
                setAppRoute('workspace');
              }}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {appRoute === 'create' && (
            <CreateResearchView
              defaultProvider={profile?.preferredProvider || 'gemini'}
              onSaveDraft={(data) => handleSaveResearch(data, false)}
              onCreateAndStart={(data) => handleSaveResearch(data, true)}
            />
          )}

          {appRoute === 'workspace' && selectedProject && (
            <ResearchWorkspace
              project={selectedProject}
              ownerId={user.uid}
              initialDataset={pendingDataset}
              autoStart={autoStartWorkspace}
              onBack={() => {
                setAutoStartWorkspace(false);
                setAppRoute('dashboard');
                loadWorkspaceData(user.uid);
              }}
              onProjectUpdated={(patch) => {
                setProjects((prev) =>
                  prev.map((p) => (p.projectId === selectedProject.projectId ? { ...p, ...patch } : p))
                );
              }}
              onActivityLogged={() => listUserActivity(user.uid).then(setActivities).catch(() => undefined)}
            />
          )}

          {appRoute === 'workspace' && !selectedProject && (
            <div className="p-8 text-center text-sm text-slate-500">
              Select a project from the Dashboard to inspect its multi-agent workspace.
            </div>
          )}

          {appRoute === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ResearchFlowApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
