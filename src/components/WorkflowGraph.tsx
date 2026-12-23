import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BaseEdge,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
  Handle,
  MarkerType,
  Node,
  Position,
  ReactFlow,
  Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AgentId, AGENTS_METADATA, AgentStatus } from '../types/research';

interface WorkflowGraphProps {
  statuses: Record<AgentId, AgentStatus>;
  revisionTriggered?: boolean;
  onSelectAgent: (agentId: AgentId) => void;
}

interface AgentNodeData extends Record<string, unknown> {
  agentId: AgentId;
  order: number;
  name: string;
  role: string;
  status: AgentStatus;
  accentHex: string;
  onSelect: (id: AgentId) => void;
}

interface AnimatedEdgeData extends Record<string, unknown> {
  state: 'idle' | 'active' | 'completed' | 'revision';
  labelText?: string;
}

// Fixed symmetrical layout coordinates connecting agent icons directly
const NODE_WIDTH = 136;
const NODE_POSITIONS: Record<AgentId, { x: number; y: number }> = {
  lead: { x: 36, y: 118 },
  literature: { x: 240, y: 20 },
  data: { x: 240, y: 216 },
  hypothesis: { x: 444, y: 118 },
  experiment: { x: 648, y: 118 },
  critic: { x: 852, y: 118 },
  report: { x: 1056, y: 118 },
};
const DIAGRAM_LOGICAL_WIDTH = 1230;
const DIAGRAM_LOGICAL_HEIGHT = 360;

const CELEBRATION_COLORS = ['#0D9488', '#0891B2', '#1D4ED8', '#6D28D9', '#38BDF8', '#2DD4BF'];

// Unified AI Agent robot avatar icon for every agent in the network
const AGENT_ROBOT_ICON = '/assets/aistudio/image_10032d9b.png';

const AGENT_THEMES: Record<
  AgentId,
  {
    accent: string;
  }
> = {
  lead: { accent: '#1D4ED8' },
  literature: { accent: '#0891B2' },
  data: { accent: '#0D9488' },
  hypothesis: { accent: '#6D28D9' },
  experiment: { accent: '#2563EB' },
  critic: { accent: '#D97706' },
  report: { accent: '#0F2747' },
};

/**
 * Animated inter-agent communication lines with streaming glowing data packets
 */
function AnimatedFlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<Edge<AnimatedEdgeData>>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const state = data?.state || 'idle';
  const strokeColor =
    state === 'revision'
      ? '#D97706'
      : state === 'active'
        ? '#1D4ED8'
        : state === 'completed'
          ? '#0D9488'
          : '#94A3B8';

  const strokeWidth =
    state === 'active' ? 3 : state === 'completed' ? 2.25 : state === 'revision' ? 2.2 : 1.75;

  return (
    <g>
      {/* Background radiant aura for active & completed channels */}
      {state === 'active' && (
        <path
          d={edgePath}
          fill="none"
          stroke="#38BDF8"
          strokeWidth={9}
          strokeOpacity={0.22}
          strokeLinecap="round"
        />
      )}
      {state === 'completed' && (
        <path
          d={edgePath}
          fill="none"
          stroke="#0D9488"
          strokeWidth={5}
          strokeOpacity={0.14}
          strokeLinecap="round"
        />
      )}

      {/* Primary Connection Line */}
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={state === 'active' || state === 'revision' ? 'rf-edge-animated' : undefined}
        style={{
          stroke: strokeColor,
          strokeWidth,
          strokeDasharray: state === 'revision' ? '6 5' : state === 'active' ? '7 7' : undefined,
          opacity: state === 'idle' ? 0.55 : 1,
        }}
      />

      {/* Continuous glowing data packets / particles moving along the communication route */}
      {(state === 'active' || state === 'revision') && (
        <>
          {/* Primary leading data packet */}
          <circle
            r={5}
            fill={state === 'revision' ? '#F59E0B' : '#1D4ED8'}
            stroke="#FFFFFF"
            strokeWidth={1.5}
            style={{ filter: 'drop-shadow(0 0 5px rgba(37, 99, 235, 0.85))' }}
          >
            <animateMotion
              dur={state === 'revision' ? '1.8s' : '1.3s'}
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>

          {/* Staggered trailing packet 1 */}
          <circle
            r={3.5}
            fill={state === 'revision' ? '#FCD34D' : '#38BDF8'}
            opacity={0.85}
          >
            <animateMotion
              dur={state === 'revision' ? '1.8s' : '1.3s'}
              begin={state === 'revision' ? '0.6s' : '0.42s'}
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>

          {/* Staggered trailing packet 2 */}
          <circle
            r={2.5}
            fill={state === 'revision' ? '#FDE68A' : '#60A5FA'}
            opacity={0.7}
          >
            <animateMotion
              dur={state === 'revision' ? '1.8s' : '1.3s'}
              begin={state === 'revision' ? '1.2s' : '0.84s'}
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
        </>
      )}

      {data?.labelText && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'none',
            }}
            className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-semibold border shadow-xs uppercase tracking-wider ${
              state === 'revision'
                ? 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-600'
                : state === 'active'
                  ? 'bg-blue-50 dark:bg-sky-950/90 text-[#1D4ED8] dark:text-[#38BDF8] border-blue-300 dark:border-sky-600'
                  : state === 'completed'
                    ? 'bg-teal-50 dark:bg-teal-950/90 text-[#0D9488] dark:text-teal-300 border-teal-300 dark:border-teal-700'
                    : 'bg-white/95 dark:bg-[#0D131F]/95 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            {data.labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
}

/**
 * Modern Icon-Based Agent Node:
 * - Direct connection between agent icon orbs (NO surrounding boxes/cards)
 * - Agent name and status placed cleanly underneath each respective agent icon
 */
function AgentFlowNode({ data }: { data: AgentNodeData }) {
  const theme = AGENT_THEMES[data.agentId] || AGENT_THEMES.lead;

  const statusLabel: Record<AgentStatus, string> = {
    idle: 'Pending',
    queued: 'Queued',
    running: 'Working...',
    completed: 'Completed',
    failed: 'Failed',
    needs_revision: 'Revision',
  };

  const statusBadgeClass: Record<AgentStatus, string> = {
    idle: 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    queued: 'bg-sky-50 dark:bg-sky-950/70 text-[#0891B2] dark:text-[#38BDF8] border border-sky-200 dark:border-sky-700/80',
    running: 'bg-[#1D4ED8] text-white font-semibold shadow-xs border border-blue-400',
    completed: 'bg-teal-50 dark:bg-teal-950/80 text-[#0D9488] dark:text-teal-300 border border-teal-300 dark:border-teal-700/80 font-semibold',
    failed: 'bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-300 border border-red-300 dark:border-red-800 font-semibold',
    needs_revision: 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-semibold',
  };

  // Agent Icon Orb styling (handles attach directly to this orb)
  const iconOrbClass: Record<AgentStatus, string> = {
    idle: 'bg-white dark:bg-[#0D131F] border-2 border-slate-300 dark:border-slate-700 shadow-sm group-hover:border-blue-400 dark:group-hover:border-sky-500 group-hover:shadow-md',
    queued: 'bg-sky-50/90 dark:bg-sky-950/60 border-2 border-sky-400 shadow-sm',
    running: 'rf-agent-active bg-blue-50 dark:bg-[#0C1D3A] border-2 border-[#1D4ED8] dark:border-[#38BDF8] shadow-lg shadow-blue-500/30 ring-4 ring-sky-400/35',
    completed: 'rf-agent-completed bg-teal-50 dark:bg-[#09272E] border-2 border-teal-500 dark:border-teal-400 shadow-md shadow-teal-500/20 ring-2 ring-teal-400/35',
    failed: 'bg-red-50 dark:bg-red-950/60 border-2 border-red-400 shadow-md',
    needs_revision: 'bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-400 shadow-md',
  };

  const renderStatusIcon = () => {
    switch (data.status) {
      case 'running':
        return <Loader2 className="w-3 h-3 animate-spin text-white" />;
      case 'completed':
        return <Check className="w-3 h-3 text-[#0D9488] dark:text-teal-300 stroke-[2.5]" />;
      case 'failed':
        return <XCircle className="w-3 h-3 text-red-500" />;
      case 'needs_revision':
        return <AlertTriangle className="w-3 h-3 text-amber-600" />;
      default:
        return <Clock className="w-3 h-3 text-slate-400" />;
    }
  };

  return (
    <button
      type="button"
      onClick={() => data.onSelect(data.agentId)}
      style={{ width: NODE_WIDTH }}
      className="flex flex-col items-center text-center cursor-pointer select-none group focus:outline-none"
    >
      {/* Agent Icon Orb (Connections connect directly to this icon) */}
      <div
        className={`relative w-16 h-16 rounded-2xl flex items-center justify-center p-1.5 transition-all duration-300 ${iconOrbClass[data.status]}`}
      >
        {/* Target handle on Left of the icon orb */}
        <Handle
          type="target"
          position={Position.Left}
          className="!w-2.5 !h-2.5 !border-2 !border-white dark:!border-[#0D131F] !-left-1.5 transition-colors"
          style={{
            backgroundColor:
              data.status === 'running'
                ? '#1D4ED8'
                : data.status === 'completed'
                  ? '#0D9488'
                  : '#94A3B8',
          }}
        />

        {/* Robot Agent Icon used for all agents */}
        <img
          src={AGENT_ROBOT_ICON}
          alt={`${data.name} robot icon`}
          className="w-11 h-11 object-contain drop-shadow-xs transition-transform group-hover:scale-105 pointer-events-none select-none"
        />

        {/* Small badge overlay on icon orb */}
        {data.status === 'completed' && (
          <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-md border-2 border-white dark:border-[#0D131F]">
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
        )}
        {data.status === 'running' && (
          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#1D4ED8] text-white flex items-center justify-center shadow-md border border-white dark:border-[#0D131F] rf-beacon">
            <Loader2 className="w-3 h-3 animate-spin stroke-[2.5]" />
          </span>
        )}

        {/* Source handle on Right of the icon orb */}
        <Handle
          type="source"
          position={Position.Right}
          className="!w-2.5 !h-2.5 !border-2 !border-white dark:!border-[#0D131F] !-right-1.5 transition-colors"
          style={{
            backgroundColor:
              data.status === 'completed'
                ? '#0D9488'
                : data.status === 'running'
                  ? '#1D4ED8'
                  : '#94A3B8',
          }}
        />
      </div>

      {/* Agent Name UNDER the respective agent (clean text, no box) */}
      <div className="mt-2.5 w-full px-1">
        <div className="font-display text-[12.5px] font-bold text-[#0F2747] dark:text-white leading-tight">
          {data.name}
        </div>
        {/* Status text badge under the name */}
        <div className="mt-1 flex items-center justify-center">
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono leading-none ${statusBadgeClass[data.status]}`}
          >
            {renderStatusIcon()}
            <span>{statusLabel[data.status]}</span>
          </span>
        </div>
      </div>
    </button>
  );
}

const nodeTypes = { agentNode: AgentFlowNode };
const edgeTypes = { animatedFlow: AnimatedFlowEdge };

export function WorkflowGraph({ statuses, revisionTriggered, onSelectAgent }: WorkflowGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [staticViewport, setStaticViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 0.85 });
  const [showBurst, setShowBurst] = useState(false);
  const prevAllDoneRef = useRef(false);

  // Measure container size strictly once on mount (and window resize only) — NEVER during workflow execution
  useEffect(() => {
    const computeStaticViewport = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0 || h <= 0) return;
      const padX = 24;
      const padY = 20;
      const scaleX = (w - padX * 2) / DIAGRAM_LOGICAL_WIDTH;
      const scaleY = (h - padY * 2) / DIAGRAM_LOGICAL_HEIGHT;
      const zoom = Math.min(1.15, Math.max(0.45, Math.min(scaleX, scaleY)));
      const x = Math.round((w - DIAGRAM_LOGICAL_WIDTH * zoom) / 2);
      const y = Math.round((h - DIAGRAM_LOGICAL_HEIGHT * zoom) / 2);
      setStaticViewport({ x, y, zoom });
    };

    computeStaticViewport();
    window.addEventListener('resize', computeStaticViewport);
    return () => window.removeEventListener('resize', computeStaticViewport);
  }, []);

  const allCompleted = AGENTS_METADATA.every((m) => statuses[m.id] === 'completed');

  useEffect(() => {
    if (allCompleted && !prevAllDoneRef.current) {
      setShowBurst(true);
      const timer = window.setTimeout(() => setShowBurst(false), 3800);
      prevAllDoneRef.current = true;
      return () => window.clearTimeout(timer);
    }
    if (!allCompleted) {
      prevAllDoneRef.current = false;
      setShowBurst(false);
    }
  }, [allCompleted]);

  // Identify active step so a single smooth travelling indicator glides from step to step
  const activeMeta = useMemo(() => {
    const running = AGENTS_METADATA.filter((m) => statuses[m.id] === 'running');
    if (running.length > 0) return running[0];
    const queued = AGENTS_METADATA.filter((m) => statuses[m.id] === 'queued');
    if (queued.length > 0) return queued[0];
    return null;
  }, [statuses]);

  const indicatorStyle = useMemo<React.CSSProperties>(() => {
    if (!activeMeta) {
      return { opacity: 0, pointerEvents: 'none' };
    }
    const target = NODE_POSITIONS[activeMeta.id];
    // Glide directly to the top edge of the active agent icon orb
    const leftPx = staticViewport.x + (target.x + NODE_WIDTH / 2) * staticViewport.zoom;
    const topPx = staticViewport.y + (target.y - 10) * staticViewport.zoom;
    return {
      opacity: 1,
      transform: `translate3d(${leftPx}px, ${topPx}px, 0) translate(-50%, -50%)`,
      transition: 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease',
      pointerEvents: 'none',
    };
  }, [activeMeta, staticViewport]);

  const nodes: Node[] = useMemo(() => {
    return AGENTS_METADATA.map((meta) => ({
      id: meta.id,
      type: 'agentNode',
      position: NODE_POSITIONS[meta.id],
      draggable: false,
      selectable: false,
      data: {
        agentId: meta.id,
        order: meta.order,
        name: meta.name,
        role: meta.role,
        status: statuses[meta.id] || 'idle',
        accentHex: meta.accentHex,
        onSelect: onSelectAgent,
      },
    }));
  }, [statuses, onSelectAgent]);

  const edges: Edge<AnimatedEdgeData>[] = useMemo(() => {
    const resolveEdgeState = (source: AgentId, target: AgentId): AnimatedEdgeData['state'] => {
      // Animate edge entering a running step or handing off from a running/completed step to next queued/running step
      if (
        statuses[target] === 'running' ||
        statuses[source] === 'running' ||
        (statuses[source] === 'completed' && statuses[target] === 'queued')
      ) {
        return 'active';
      }
      if (statuses[source] === 'completed' && (statuses[target] === 'completed' || statuses[target] === 'needs_revision')) {
        return 'completed';
      }
      if (statuses[source] === 'completed' && statuses[target] === 'idle') {
        return 'idle';
      }
      return 'idle';
    };

    const makeEdge = (id: string, source: AgentId, target: AgentId, labelText?: string): Edge<AnimatedEdgeData> => {
      const state = resolveEdgeState(source, target);
      const markerColor = state === 'active' ? '#1D4ED8' : state === 'completed' ? '#0D9488' : '#94A3B8';
      return {
        id,
        source,
        target,
        type: 'animatedFlow',
        data: { state, labelText },
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: markerColor },
      };
    };

    const list: Edge<AnimatedEdgeData>[] = [
      makeEdge('e-lead-lit', 'lead', 'literature', 'parallel'),
      makeEdge('e-lead-data', 'lead', 'data', 'parallel'),
      makeEdge('e-lit-hyp', 'literature', 'hypothesis'),
      makeEdge('e-data-hyp', 'data', 'hypothesis'),
      makeEdge('e-hyp-exp', 'hypothesis', 'experiment'),
      makeEdge('e-exp-critic', 'experiment', 'critic'),
      makeEdge('e-critic-report', 'critic', 'report', statuses.critic === 'completed' ? 'approved' : 'gate'),
    ];

    if (revisionTriggered) {
      list.push({
        id: 'e-critic-revise',
        source: 'critic',
        target: 'experiment',
        type: 'animatedFlow',
        data: { state: 'revision', labelText: 'revision route' },
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: '#D97706' },
      });
    }

    return list;
  }, [statuses, revisionTriggered]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[360px] sm:h-[390px] rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B111E] overflow-hidden shadow-xs select-none"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        viewport={staticViewport}
        minZoom={staticViewport.zoom}
        maxZoom={staticViewport.zoom}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        panOnDrag={false}
        panOnScroll={false}
        preventScrolling={false}
        autoPanOnNodeFocus={false}
        autoPanOnConnect={false}
      >
        <Background gap={24} size={1.2} color="rgba(148, 163, 184, 0.22)" />
      </ReactFlow>

      {/* Smooth sliding travelling indicator highlighting the active step without moving or zooming the diagram */}
      <div
        aria-hidden="true"
        style={indicatorStyle}
        className="absolute top-0 left-0 z-20 flex items-center gap-1.5"
      >
        <span className="w-3 h-3 rounded-full bg-[#1D4ED8] dark:bg-[#38BDF8] border-2 border-white dark:border-[#0D131F] rf-beacon" />
      </div>

      {/* Modern floating celebration badge when all 7 agents complete */}
      {allCompleted && (
        <div
          aria-live="polite"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/95 dark:bg-[#0D131F]/95 border border-teal-400/70 dark:border-teal-500/60 shadow-lg text-xs font-semibold text-[#0D9488] dark:text-teal-300 pointer-events-none transition-all rf-celebration-in backdrop-blur-xs"
        >
          <Sparkles className="w-4 h-4 text-[#0D9488] dark:text-teal-400 animate-pulse" />
          <span>All 7 Agents Completed Successfully • Research Ready</span>
        </div>
      )}

      {/* Subtle fixed-area celebration confetti & glowing particles when all 7 agents complete */}
      {showBurst && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {Array.from({ length: 24 }).map((_, i) => {
            const leftPct = 6 + ((i * 37) % 88);
            const driftX = (i % 2 === 0 ? 1 : -1) * (10 + (i % 5) * 6);
            const delay = (i % 7) * 0.12;
            const dur = 2.2 + (i % 4) * 0.35;
            const isGlowDot = i % 3 === 0;
            return isGlowDot ? (
              <span
                key={`g-${i}`}
                className="absolute bottom-6 w-2 h-2 rounded-full rf-sparkle-particle"
                style={
                  {
                    left: `${leftPct}%`,
                    backgroundColor: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length],
                    boxShadow: `0 0 8px ${CELEBRATION_COLORS[i % CELEBRATION_COLORS.length]}`,
                    '--rf-drift-x': `${driftX * 0.5}px`,
                    '--rf-delay': `${delay}s`,
                    '--rf-dur': `${dur}s`,
                  } as React.CSSProperties
                }
              />
            ) : (
              <span
                key={`c-${i}`}
                className="absolute top-0 w-2 h-2 rounded-[2px] rf-confetti-piece"
                style={
                  {
                    left: `${leftPct}%`,
                    backgroundColor: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length],
                    '--rf-drift-x': `${driftX}px`,
                    '--rf-delay': `${delay}s`,
                    '--rf-dur': `${dur}s`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

