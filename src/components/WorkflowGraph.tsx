import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  Node,
  Position,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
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

function AgentFlowNode({ data }: { data: AgentNodeData }) {
  const statusLabel: Record<AgentStatus, string> = {
    idle: 'Pending',
    queued: 'Queued',
    running: 'Running',
    completed: 'Completed',
    failed: 'Failed',
    needs_revision: 'Revision',
  };

  const statusTone: Record<AgentStatus, string> = {
    idle: 'text-slate-500 dark:text-slate-400',
    queued: 'text-blue-600 dark:text-blue-400',
    running: 'text-cyan-600 dark:text-cyan-400',
    completed: 'text-emerald-600 dark:text-emerald-400',
    failed: 'text-red-600 dark:text-red-400',
    needs_revision: 'text-amber-600 dark:text-amber-400',
  };

  const borderTone: Record<AgentStatus, string> = {
    idle: 'border-slate-200 dark:border-slate-700',
    queued: 'border-blue-400 dark:border-blue-500',
    running: 'border-cyan-500 dark:border-cyan-400 ring-2 ring-cyan-500/20',
    completed: 'border-emerald-500/60 dark:border-emerald-500/50',
    failed: 'border-red-500/60 dark:border-red-500/50',
    needs_revision: 'border-amber-500/70 dark:border-amber-400/60',
  };

  const renderIcon = () => {
    switch (data.status) {
      case 'running':
        return <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-500" />;
      case 'completed':
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />;
      case 'failed':
        return <XCircle className="w-3.5 h-3.5 text-red-500" />;
      case 'needs_revision':
        return <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />;
      default:
        return <Clock className="w-3.5 h-3.5 text-slate-400" />;
    }
  };

  return (
    <button
      type="button"
      onClick={() => data.onSelect(data.agentId)}
      className={`w-[210px] text-left rounded-lg border bg-white dark:bg-[#0F1623] p-3 transition-all hover:shadow-md cursor-pointer ${borderTone[data.status]}`}
    >
      <Handle type="target" position={Position.Left} className="!bg-slate-400 !w-2 !h-2 !border-0" />
      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
        <span style={{ color: data.accentHex }} className="font-semibold">
          0{data.order}
        </span>
        <span className={`inline-flex items-center gap-1 font-medium ${statusTone[data.status]}`}>
          {renderIcon()}
          {statusLabel[data.status]}
        </span>
      </div>
      <div className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
        {data.name}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
        {data.role}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-slate-400 !w-2 !h-2 !border-0" />
    </button>
  );
}

const nodeTypes = { agentNode: AgentFlowNode };

export function WorkflowGraph({ statuses, revisionTriggered, onSelectAgent }: WorkflowGraphProps) {
  const nodes: Node[] = useMemo(() => {
    const pos: Record<AgentId, { x: number; y: number }> = {
      lead: { x: 20, y: 120 },
      literature: { x: 280, y: 30 },
      data: { x: 280, y: 210 },
      hypothesis: { x: 540, y: 120 },
      experiment: { x: 800, y: 120 },
      critic: { x: 1060, y: 120 },
      report: { x: 1320, y: 120 },
    };

    return AGENTS_METADATA.map((meta) => ({
      id: meta.id,
      type: 'agentNode',
      position: pos[meta.id],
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

  const edges: Edge[] = useMemo(() => {
    const activeEdge = (from: AgentId) => statuses[from] === 'completed';
    const runningEdge = (to: AgentId) => statuses[to] === 'running';

    const makeEdge = (id: string, source: AgentId, target: AgentId, label?: string): Edge => ({
      id,
      source,
      target,
      label,
      animated: runningEdge(target),
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: activeEdge(source) ? '#0891B2' : '#94A3B8' },
      style: {
        stroke: activeEdge(source) ? '#0891B2' : '#94A3B8',
        strokeWidth: activeEdge(source) ? 2 : 1.5,
      },
      labelStyle: { fontSize: 10, fill: '#64748B', fontFamily: 'IBM Plex Mono' },
    });

    const list: Edge[] = [
      makeEdge('e-lead-lit', 'lead', 'literature', 'parallel'),
      makeEdge('e-lead-data', 'lead', 'data', 'parallel'),
      makeEdge('e-lit-hyp', 'literature', 'hypothesis'),
      makeEdge('e-data-hyp', 'data', 'hypothesis'),
      makeEdge('e-hyp-exp', 'hypothesis', 'experiment'),
      makeEdge('e-exp-critic', 'experiment', 'critic'),
      makeEdge('e-critic-report', 'critic', 'report', 'approved'),
    ];

    if (revisionTriggered) {
      list.push({
        id: 'e-critic-revise',
        source: 'critic',
        target: 'experiment',
        label: 'revision route',
        animated: true,
        style: { stroke: '#D97706', strokeWidth: 1.8, strokeDasharray: '5 4' },
        labelStyle: { fontSize: 10, fill: '#D97706', fontFamily: 'IBM Plex Mono' },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: '#D97706' },
      });
    }

    return list;
  }, [statuses, revisionTriggered]);

  return (
    <div className="w-full h-[360px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080D17] overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        panOnScroll
      >
        <Background gap={22} size={1} color="rgba(148,163,184,0.2)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
