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
      const saved = localStorage.getItem('rf_theme_v3');
      if (saved) return saved === 'dark';
      return true;
    } catch {
      return true;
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
      localStorage.setItem('rf_theme_v3', darkMode ? 'dark' : 'light');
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
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#060911] text-slate-600 dark:text-slate-300 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8] dark:text-[#38BDF8]" />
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
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060911] text-slate-900 dark:text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white/95 dark:bg-[#0D131F]/95 backdrop-blur-md no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-6">
          {/* Brand */}
          <button
            onClick={() => {
              setAutoStartWorkspace(false);
              setAppRoute('dashboard');
            }}
            className="flex items-center gap-2.5 shrink-0 group focus:outline-none"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#1D4ED8] to-[#0891B2] flex items-center justify-center text-white font-display font-bold text-sm shadow-sm">
              RF
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#0F2747] dark:text-white whitespace-nowrap">
              ResearchFlow <span className="text-[#1D4ED8] dark:text-[#38BDF8]">AI</span>
            </span>
          </button>

          {/* Desktop Center Navigation */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-2">
            {navItems.map(({ id, label, icon: Icon }) => {
              const isActive = appRoute === id || (id === 'dashboard' && appRoute === 'workspace');
              return (
                <button
                  key={id}
                  onClick={() => {
                    setAutoStartWorkspace(false);
                    setAppRoute(id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#1D4ED8] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E293B]/60 hover:text-[#0F2747] dark:hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-200' : 'text-slate-400'}`} />
                  {label}
                  {isActive && (
                    <span className="absolute -bottom-[17px] left-3 right-3 h-[3px] rounded-t-full bg-[#0EA5E9]" />
                  )}
                </button>
              );
            })}
            <span className="w-px h-5 bg-[#E2E8F0] dark:bg-[#1E293B] mx-1" aria-hidden="true" />
            <button
              onClick={replayIntro}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium text-[#0891B2] dark:text-[#38BDF8] hover:bg-cyan-50 dark:hover:bg-cyan-950/30 transition-colors whitespace-nowrap shrink-0"
            >
              <PlayCircle className="w-4 h-4 shrink-0" />
              Watch Intro
            </button>
          </nav>

          {/* Desktop Right Utilities */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <button
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E2E8F0] dark:border-[#1E293B] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E293B]/60 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#1D4ED8]" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>

            <div className="flex items-center gap-2.5 pl-2 border-l border-[#E2E8F0] dark:border-[#1E293B]">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-[#E2E8F0] dark:border-[#1E293B]"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#1D4ED8] text-white font-display font-semibold text-xs flex items-center justify-center shrink-0">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="hidden xl:block max-w-[140px]">
                <div className="text-xs font-semibold text-[#0F2747] dark:text-white truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
              </div>
              <button
                onClick={handleLogout}
                title="Log out"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E2E8F0] dark:border-[#1E293B] rounded-lg text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log out</span>
              </button>
            </div>
          </div>

          {/* Mobile Controls */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E293B]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#1D4ED8]" />}
            </button>
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="p-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E293B]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0D131F] px-4 py-4 space-y-2 shadow-lg">
            {navItems.map(({ id, label, icon: Icon }) => {
              const isActive = appRoute === id || (id === 'dashboard' && appRoute === 'workspace');
              return (
                <button
                  key={id}
                  onClick={() => {
                    setAutoStartWorkspace(false);
                    setAppRoute(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E293B]/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-sky-200' : 'text-slate-400'}`} />
                  {label}
                </button>
              );
            })}
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                replayIntro();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-[#0891B2] dark:text-[#38BDF8] hover:bg-cyan-50 dark:hover:bg-cyan-950/30"
            >
              <PlayCircle className="w-4 h-4" />
              Watch Intro
            </button>
            <div className="flex items-center justify-between pt-3 mt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F2747] dark:text-white truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 rounded-lg shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log out
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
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
