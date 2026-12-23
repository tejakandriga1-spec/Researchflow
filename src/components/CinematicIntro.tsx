import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { AGENTS_METADATA } from '../types/research';

interface CinematicIntroProps {
  onComplete: () => void;
}

const SCENES = [
  {
    id: 0,
    label: '01 · Introduction',
    title: 'Automating Scientific Discovery',
    subtitle: 'A unified research environment built to replace fragmented manual workflows across literature, data, statistics, and writing.',
    durationMs: 3600,
  },
  {
    id: 1,
    label: '02 · Discovery',
    title: 'Global Scholarly Intelligence',
    subtitle: 'Live retrieval across OpenAlex, Crossref, and Semantic Scholar maps peer-reviewed publications and exposes research gaps.',
    durationMs: 3800,
  },
  {
    id: 2,
    label: '03 · Analysis',
    title: 'Data & Statistical Rigor',
    subtitle: 'Automated dataset cleaning, correlation matrices, and exact parametric or non-parametric inference without fabricated metrics.',
    durationMs: 3800,
  },
  {
    id: 3,
    label: '04 · Seven Agents',
    title: 'Seven Specialized AI Agents',
    subtitle: 'Each agent operates with a dedicated role, structured inputs, quality validation, and verifiable intermediate artifacts.',
    durationMs: 4600,
  },
  {
    id: 4,
    label: '05 · Collaboration',
    title: 'One Coordinated Research Network',
    subtitle: 'Research Lead, Literature, Data, Hypothesis, Experiment, Critic, and Report agents collaborate from problem statement to PDF/DOCX.',
    durationMs: 4400,
  },
];

const HERO_LAB_IMG = '/src/assets/images/hero_research_lab_1797938664726.jpg';
const GLOBE_IMG = '/src/assets/images/intro_digital_globe_1797938663945.jpg';
const DATA_IMG = '/src/assets/images/feature_data_intelligence_1797938665226.jpg';

export function CinematicIntro({ onComplete }: CinematicIntroProps) {
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [revealedAgents, setRevealedAgents] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Smooth Canvas 2D neural particle network background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = prefersReduced ? 24 : 58;
    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: 1.2 + (i % 3) * 0.65,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
          if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 150) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(14, 165, 233, ${0.28 * (1 - dist / 150)})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
      animId = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Scene timeline progression
  useEffect(() => {
    if (!playing) return;
    const duration = SCENES[scene].durationMs;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);
      if (scene === 3) {
        setRevealedAgents(Math.min(7, Math.floor((elapsed / (duration * 0.78)) * 7) + 1));
      } else if (scene === 4) {
        setRevealedAgents(7);
      }
      if (elapsed >= duration) {
        if (scene < SCENES.length - 1) {
          setScene((s) => s + 1);
          setProgress(0);
        } else {
          setPlaying(false);
          setProgress(100);
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene, playing]);

  const active = SCENES[scene];

  // Radial geometry for 7 AI agents in Scenes 4 & 5
  const cx = 360;
  const cy = 220;
  const radius = 152;
  const agentPositions = AGENTS_METADATA.map((a, i) => {
    const angle = (i / 7) * Math.PI * 2 - Math.PI / 2;
    return {
      ...a,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  });

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#060911] text-slate-100 overflow-hidden select-none">
      {/* Live Canvas neural network layer */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full opacity-60 pointer-events-none" />

      {/* Background cinematic media cross-fades */}
      <div className={`absolute inset-0 transition-opacity duration-700 ${scene === 0 ? 'opacity-35' : 'opacity-0'}`}>
        <img src={HERO_LAB_IMG} alt="ResearchFlow AI laboratory" referrerPolicy="no-referrer" className="w-full h-full object-cover scale-105" />
      </div>
      <div className={`absolute inset-0 transition-opacity duration-700 ${scene === 1 ? 'opacity-40' : 'opacity-0'}`}>
        <img src={GLOBE_IMG} alt="Global scientific research network globe" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
      </div>
      <div className={`absolute inset-0 transition-opacity duration-700 ${scene === 2 ? 'opacity-40' : 'opacity-0'}`}>
        <img src={DATA_IMG} alt="Volumetric statistical research visualization" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
      </div>

      {/* Measured contrast scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#060911]/88 via-[#0F2747]/55 to-[#060911]/95 pointer-events-none" />

      {/* Top navigation chrome */}
      <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-4 bg-[#0D131F]/80 backdrop-blur-md border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#1D4ED8] to-[#0891B2] flex items-center justify-center text-white font-display font-bold text-sm shadow-sm">
            RF
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            ResearchFlow <span className="text-[#38BDF8]">AI</span>
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline text-xs font-mono text-slate-400 tabular-nums">
            {scene + 1} / {SCENES.length}
          </span>
          <button
            onClick={onComplete}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 border border-slate-700 bg-slate-900/60 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Skip Intro
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center cinematic stage */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center max-w-5xl mx-auto w-full">
        {/* Scene 1 Visual: Focused emblem + title */}
        {scene === 0 && (
          <div key="s0" className="rf-fade-up flex flex-col items-center">
            <div className="relative w-24 h-24 mb-8 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border border-[#38BDF8]/45 rf-pulse-ring" />
              <div className="absolute inset-3 rounded-full border border-[#0891B2]/55 rf-spin-slow" />
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#38BDF8] via-[#1D4ED8] to-[#0D9488] shadow-lg shadow-sky-500/35" />
            </div>
            <p className="text-xs font-mono tracking-widest uppercase text-[#38BDF8] mb-3">
              Multi-Agent Scientific Automation
            </p>
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-white max-w-3xl [text-wrap:balance]">
              {active.title}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              {active.subtitle}
            </p>
          </div>
        )}

        {/* Scene 2 Visual: Global Research Papers & Orbit */}
        {scene === 1 && (
          <div key="s1" className="rf-fade-up flex flex-col items-center w-full">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl w-full mb-8">
              {[
                { src: 'OpenAlex API', desc: 'Peer-reviewed works & citation graphs' },
                { src: 'Crossref API', desc: 'Verified DOIs & journal metadata' },
                { src: 'Semantic Scholar', desc: 'Abstract synthesis & impact counts' },
              ].map((item, idx) => (
                <div
                  key={item.src}
                  className="bg-[#0D131F]/80 border border-slate-700/75 rounded-xl p-4 text-left backdrop-blur-md shadow-lg rf-drift"
                  style={{ animationDelay: `${idx * 0.4}s` }}
                >
                  <div className="text-xs font-mono text-[#38BDF8] mb-1">0{idx + 1}. Live Index</div>
                  <div className="font-display font-semibold text-white text-sm">{item.src}</div>
                  <div className="text-xs text-slate-400 mt-1">{item.desc}</div>
                </div>
              ))}
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-white [text-wrap:balance]">
              {active.title}
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-2xl">{active.subtitle}</p>
          </div>
        )}

        {/* Scene 3 Visual: Animated Statistical Curve */}
        {scene === 2 && (
          <div key="s2" className="rf-fade-up flex flex-col items-center w-full">
            <div className="w-full max-w-2xl bg-[#0D131F]/85 border border-slate-700/75 rounded-xl p-5 mb-7 backdrop-blur-md shadow-lg">
              <svg viewBox="0 0 640 180" className="w-full h-36 sm:h-44">
                <defs>
                  <linearGradient id="introArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {[40, 80, 120, 155].map((y) => (
                  <line key={y} x1="20" y1={y} x2="620" y2={y} stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
                ))}
                <path
                  d="M20 155 C 120 150, 190 120, 260 88 S 410 38, 620 26 L 620 155 Z"
                  fill="url(#introArea)"
                />
                <path
                  d="M20 155 C 120 150, 190 120, 260 88 S 410 38, 620 26"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  strokeDasharray="700"
                  strokeDashoffset="0"
                />
                {[
                  [90, 146], [150, 132], [215, 114], [285, 86], [350, 62], [430, 50], [515, 36], [585, 29],
                ].map(([px, py], i) => (
                  <circle key={i} cx={px} cy={py} r="4" fill="#2DD4BF" stroke="#060911" strokeWidth="1.5" />
                ))}
                <line x1="20" y1="155" x2="620" y2="28" stroke="#60A5FA" strokeWidth="1.5" strokeDasharray="5 5" opacity="0.85" />
              </svg>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800 text-xs font-mono text-slate-300 tabular-nums">
                <span>Welch&apos;s t-test · ANOVA · Chi-Square</span>
                <span className="text-[#38BDF8]">Pearson r · Spearman ρ · OLS Regression</span>
              </div>
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-white [text-wrap:balance]">
              {active.title}
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-2xl">{active.subtitle}</p>
          </div>
        )}

        {/* Scene 4 & 5 Visual: Seven AI Agent Nodes & Collaborative Constellation */}
        {(scene === 3 || scene === 4) && (
          <div key="s34" className="rf-fade-up flex flex-col items-center w-full">
            <svg viewBox="0 0 720 440" className="w-full max-w-3xl h-64 sm:h-80 mb-3">
              {/* Outer orbital guide rings */}
              <circle cx={cx} cy={cy} r={radius} fill="none" stroke="rgba(148,163,184,0.2)" strokeDasharray="4 6" />
              <circle cx={cx} cy={cy} r={radius - 58} fill="none" stroke="rgba(56,189,248,0.22)" />

              {/* Connections between central hub and each agent */}
              {agentPositions.map((node, i) => {
                const visible = scene === 4 || i < revealedAgents;
                const nextNode = agentPositions[(i + 1) % agentPositions.length];
                return (
                  <g key={`links-${node.id}`} className="transition-opacity duration-500" style={{ opacity: visible ? 1 : 0 }}>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={node.x}
                      y2={node.y}
                      stroke={scene === 4 ? '#38BDF8' : '#1D4ED8'}
                      strokeWidth={scene === 4 ? 2 : 1.2}
                      opacity={scene === 4 ? 0.78 : 0.48}
                    />
                    {scene === 4 && (
                      <line
                        x1={node.x}
                        y1={node.y}
                        x2={nextNode.x}
                        y2={nextNode.y}
                        stroke="#0D9488"
                        strokeWidth="1.2"
                        opacity="0.45"
                      />
                    )}
                  </g>
                );
              })}

              {/* Central ResearchFlow Coordinator Core */}
              <circle cx={cx} cy={cy} r={44} fill="#0D131F" stroke="#38BDF8" strokeWidth={scene === 4 ? 2.5 : 1.5} />
              <text x={cx} y={cy - 4} textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans">
                ResearchFlow
              </text>
              <text x={cx} y={cy + 12} textAnchor="middle" fill="#38BDF8" fontSize="10" fontFamily="IBM Plex Mono">
                7-Agent Core
              </text>

              {/* 7 Individual Glowing Agent Nodes */}
              {agentPositions.map((node, i) => {
                const visible = scene === 4 || i < revealedAgents;
                const labelBelow = node.y >= cy;
                return (
                  <g
                    key={node.id}
                    className="transition-all duration-500"
                    style={{ opacity: visible ? 1 : 0, transform: visible ? 'scale(1)' : 'scale(0.8)', transformOrigin: `${node.x}px ${node.y}px` }}
                  >
                    <circle cx={node.x} cy={node.y} r={24} fill="#0D131F" stroke={node.accentHex} strokeWidth="2.5" />
                    <text x={node.x} y={node.y + 4} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono">
                      0{node.order}
                    </text>
                    <text
                      x={node.x}
                      y={labelBelow ? node.y + 42 : node.y - 34}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Plus Jakarta Sans"
                    >
                      {node.name}
                    </text>
                  </g>
                );
              })}
            </svg>

            <h2 className="font-display text-2xl sm:text-4xl font-bold text-white [text-wrap:balance]">
              {active.title}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-300 max-w-2xl">{active.subtitle}</p>

            {scene === 4 && (
              <div className="mt-6">
                <button
                  onClick={onComplete}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg transition-colors shadow-lg whitespace-nowrap"
                >
                  Enter ResearchFlow AI
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom timeline & playback bar */}
      <div className="relative z-10 px-6 sm:px-10 py-5 border-t border-slate-800/80 bg-[#0D131F]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col gap-3">
          {/* Scene segments progress bar */}
          <div className="grid grid-cols-5 gap-2">
            {SCENES.map((s, idx) => {
              const fillPct = idx < scene ? 100 : idx === scene ? progress : 0;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setScene(idx);
                    setProgress(0);
                    setPlaying(true);
                    if (idx === 3) setRevealedAgents(1);
                    if (idx === 4) setRevealedAgents(7);
                  }}
                  className="text-left group focus:outline-none"
                >
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mb-1.5">
                    <div
                      className="h-full bg-gradient-to-r from-[#1D4ED8] to-[#38BDF8] transition-[width] duration-100"
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                  <span className={`block text-[11px] font-mono truncate transition-colors ${idx === scene ? 'text-[#38BDF8]' : 'text-slate-500 group-hover:text-slate-300'}`}>
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (scene === SCENES.length - 1 && progress >= 100) {
                    setScene(0);
                    setProgress(0);
                    setRevealedAgents(0);
                    setPlaying(true);
                  } else {
                    setPlaying((p) => !p);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 bg-slate-900/60 rounded-lg hover:bg-slate-800 transition-colors"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                onClick={() => {
                  setScene(0);
                  setProgress(0);
                  setRevealedAgents(0);
                  setPlaying(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
            </div>
            <button
              onClick={onComplete}
              className="text-xs font-medium text-[#38BDF8] hover:text-sky-300 transition-colors whitespace-nowrap"
            >
              Continue to Landing Page →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
