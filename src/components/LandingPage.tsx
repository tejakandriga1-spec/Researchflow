import React from 'react';
import { ArrowRight, BookOpen, BarChart3, FileText, Network, PlayCircle, ShieldCheck } from 'lucide-react';
import { AGENTS_METADATA } from '../types/research';

interface LandingPageProps {
  onNavigateAuth: (mode: 'signin' | 'signup') => void;
  onReplayIntro: () => void;
}

const HERO_LAB_IMG = '/src/assets/images/hero_research_lab_1797938664726.jpg';
const LIT_IMG = '/src/assets/images/feature_literature_network_1797938663675.jpg';
const DATA_IMG = '/src/assets/images/feature_data_intelligence_1797938665226.jpg';
const ORCH_IMG = '/src/assets/images/agent_orchestration_visual_1797938665114.jpg';

export function LandingPage({ onNavigateAuth, onReplayIntro }: LandingPageProps) {
  return (
    <div id="home" className="min-h-screen bg-[#060911] text-slate-100">
      {/* Top Bar Contract: exactly 3 zones (Brand wordmark | concise single-line nav links | 1 primary CTA) */}
      <header className="sticky top-0 z-40 bg-[#060911]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#home" className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            ResearchFlow AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap shrink-0">Features</a>
            <a href="#how-it-works" className="hover:text-white transition-colors whitespace-nowrap shrink-0">How It Works</a>
            <a href="#agents" className="hover:text-white transition-colors whitespace-nowrap shrink-0">Agents</a>
            <a href="#about" className="hover:text-white transition-colors whitespace-nowrap shrink-0">About</a>
            <button onClick={() => onNavigateAuth('signin')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Sign In
            </button>
          </nav>

          <button
            onClick={() => onNavigateAuth('signup')}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/70">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-mono tracking-wider uppercase text-cyan-400 mb-4">
              Collaborative Multi-Agent Research Platform
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-tight leading-[1.08] text-white [text-wrap:balance]">
              Transform Scientific Research with Collaborative AI Agents
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Automate literature discovery, data analysis, hypothesis generation, statistical experimentation, and scientific reporting through seven intelligent AI agents.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() => onNavigateAuth('signup')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
              >
                Start Research Workflow
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={onReplayIntro}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <PlayCircle className="w-4 h-4 text-cyan-400" />
                Watch Intro
              </button>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>OpenAlex &amp; Crossref live APIs</span>
              <span aria-hidden="true">·</span>
              <span>Exact statistical inference</span>
              <span aria-hidden="true">·</span>
              <span>PDF &amp; DOCX report export</span>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-800 bg-[#0D1320] min-h-[340px]">
            <img
              src={HERO_LAB_IMG}
              alt="Minimalist digital scientific laboratory with telemetry monoliths"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060911]/85 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-200">
              <span>7 Coordinated Agents</span>
              <span className="text-cyan-300">End-to-End Reproducible Pipeline</span>
            </div>
          </div>
        </div>

        {/* Full-width capability strip below split */}
        <div className="border-t border-slate-800/70 bg-[#0A0F1A]">
          <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 grid grid-cols-2 md:grid-cols-4 gap-6 text-left">
            {[
              { value: '7', label: 'Specialized AI agents' },
              { value: '3', label: 'Live scholarly paper indexes' },
              { value: '7', label: 'Exact statistical test engines' },
              { value: 'PDF / DOCX', label: 'Exportable 15-section reports' },
            ].map((item) => (
              <div key={item.label}>
                <div className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">{item.value}</div>
                <div className="text-xs text-slate-400 mt-1">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform Features Section */}
      <section id="features" className="max-w-7xl mx-auto px-6 sm:px-8 py-20 lg:py-24">
        <div className="max-w-2xl mb-14">
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3">Platform Capabilities</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
            Grounded Evidence Across Every Stage of Inquiry
          </h2>
          <p className="mt-4 text-slate-400 text-base leading-relaxed">
            Built to eliminate fabricated citations and black-box numerical outputs by separating real scholarly API retrieval and exact mathematical calculations from AI synthesis.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-10">
          <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0B101B]">
            <div className="h-64 overflow-hidden bg-[#0D1320]">
              <img
                src={LIT_IMG}
                alt="Translucent glass citation network plates representing live literature retrieval"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6">
              <div className="flex items-center gap-2 text-cyan-400 mb-2">
                <BookOpen className="w-4 h-4" />
                <span className="text-xs font-mono">OpenAlex · Crossref · Semantic Scholar</span>
              </div>
              <h3 className="font-display text-xl font-semibold text-white">Real Literature Discovery</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                Queries live academic APIs for real paper titles, authors, abstracts, DOIs, publication years, and citation counts—never inventing references.
              </p>
            </div>
          </div>

          <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0B101B]">
            <div className="h-64 overflow-hidden bg-[#0D1320]">
              <img
                src={DATA_IMG}
                alt="Volumetric regression surface and calibrated coordinate grid"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6">
              <div className="flex items-center gap-2 text-cyan-400 mb-2">
                <BarChart3 className="w-4 h-4" />
                <span className="text-xs font-mono">CSV · XLSX · XLS Non-Destructive Cleaning</span>
              </div>
              <h3 className="font-display text-xl font-semibold text-white">Verified Statistical Experiments</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                Runs exact Welch T-test, Paired T-test, Chi-square, ANOVA, Pearson, Spearman, and OLS Linear Regression directly on cleaned working copies.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { icon: Network, title: 'Interactive Workflow DAG', desc: 'Inspect node execution status, parallel fan-out, conditional Critic revision edges, and shared agent state in React Flow.' },
            { icon: ShieldCheck, title: 'Evidence-Based Critic Audit', desc: 'Flags small sample power, synthetic provenance, multiple-testing risks, and routes deficiencies back for revision.' },
            { icon: FileText, title: 'Academic PDF & DOCX Reports', desc: 'Generates structured 15-section scientific manuscripts ready for preview, printing, and direct PDF or Word download.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="border border-slate-800 rounded-xl p-6 bg-[#0B101B]">
              <Icon className="w-5 h-5 text-cyan-400 mb-4" />
              <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="border-y border-slate-800/70 bg-[#0A0F1A]">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <p className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3">Orchestrated Pipeline</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                From Problem Statement to Final Manuscript
              </h2>
              <p className="mt-4 text-sm sm:text-base text-slate-400 leading-relaxed">
                Enter your research question and optionally upload a CSV or Excel dataset. The Research Lead coordinates parallel discovery and data cleaning before sequential hypothesis testing, critique, and report synthesis.
              </p>
              <div className="mt-7 rounded-xl overflow-hidden border border-slate-800">
                <img
                  src={ORCH_IMG}
                  alt="Coordinated crystalline nodes surrounding a platinum research core"
                  referrerPolicy="no-referrer"
                  className="w-full h-52 object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-800/80 border border-slate-800 rounded-xl bg-[#0B101B]">
              {[
                { step: '01', title: 'Research Planning', desc: 'Research Lead Agent structures objectives, methodology, and task dependencies.' },
                { step: '02', title: 'Parallel Literature & Data Execution', desc: 'Literature Agent queries scholarly APIs while Data Agent inspects and cleans the dataset copy.' },
                { step: '03', title: 'Hypothesis Formulation', desc: 'Hypothesis Agent maps literature insights to dataset columns with testable H0 / H1 pairs.' },
                { step: '04', title: 'Statistical Experimentation', desc: 'Experiment Agent calculates exact test statistics, p-values, effect sizes, and 95% CIs.' },
                { step: '05', title: 'Critic Evaluation & Revision Gate', desc: 'Critic Agent audits assumptions and provenance, routing high-severity issues back if needed.' },
                { step: '06', title: 'Scientific Report Compilation', desc: 'Report Agent organizes all verified findings and references into downloadable PDF and DOCX files.' },
              ].map((row) => (
                <div key={row.step} className="p-5 flex items-start gap-5">
                  <span className="font-mono text-sm font-semibold text-cyan-400 tabular-nums shrink-0 mt-0.5">{row.step}</span>
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">{row.title}</h3>
                    <p className="text-sm text-slate-400 mt-1">{row.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Seven AI Agents Section */}
      <section id="agents" className="max-w-7xl mx-auto px-6 sm:px-8 py-20 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3">Multi-Agent Team</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
            Seven Specialized AI Agents
          </h2>
          <p className="mt-3 text-slate-400 text-base">
            Every agent contributes a distinct, auditable artifact inside your project workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {AGENTS_METADATA.map((agent) => (
            <div key={agent.id} className="border border-slate-800 rounded-xl p-6 bg-[#0B101B] flex flex-col">
              <div className="flex items-center justify-between text-xs font-mono mb-3">
                <span style={{ color: agent.accentHex }}>Agent 0{agent.order}</span>
                <span className="text-slate-500">{agent.shortName}</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-white">{agent.name}</h3>
              <p className="text-xs text-slate-400 mt-1">{agent.role}</p>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">{agent.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* About & Technology Stack */}
      <section id="about" className="border-t border-slate-800/70 bg-[#0A0F1A]">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-20 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3">About &amp; Architecture</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              Transparent Engineering for Academic Research
            </h2>
            <p className="mt-4 text-sm text-slate-400 leading-relaxed">
              ResearchFlow AI is designed as a complete undergraduate AIML scientific automation platform combining a live cloud full-stack workspace (React, TypeScript, Express, Firebase Auth/Firestore, Recharts, React Flow) with a separated Python FastAPI + LangGraph + SQLite + SciPy/Statsmodels backend package in <code className="font-mono text-cyan-300">/backend</code>.
            </p>
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            {[
              { group: 'Frontend & Visualization', items: 'React 19 · TypeScript · Tailwind CSS · React Flow · Recharts' },
              { group: 'Authentication & Cloud Data', items: 'Firebase Authentication (Google & Email) · Firestore Security Rules' },
              { group: 'Scholarly APIs & Exports', items: 'OpenAlex · Crossref · Semantic Scholar · jsPDF · docx' },
              { group: 'AI & Separated Python Stack', items: 'Gemini Interactions API · Groq/OpenAI/Anthropic routing · FastAPI · LangGraph · SQLite · SciPy' },
            ].map((stack) => (
              <div key={stack.group} className="border border-slate-800 rounded-xl p-5 bg-[#0B101B]">
                <div className="font-display font-semibold text-white mb-2">{stack.group}</div>
                <div className="text-xs font-mono text-slate-400 leading-relaxed">{stack.items}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-[#060911]">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>© 2026 ResearchFlow AI · Scientific Research Automation Platform</span>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-slate-300 transition-colors">Features</a>
            <a href="#agents" className="hover:text-slate-300 transition-colors">Agents</a>
            <button onClick={onReplayIntro} className="hover:text-slate-300 transition-colors">Replay Intro</button>
            <button onClick={() => onNavigateAuth('signin')} className="hover:text-slate-300 transition-colors">Sign In</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
