'use client';

import { Badge, Button } from '@tool-school/ui';
import { Cpu, Layers, MessageSquareText, X } from 'lucide-react';
import { useState } from 'react';
import { useTutor3dFocusListener } from '@/lib/tutor-3d-bridge';

export interface ArchitectureNodeSpec {
  id: string;
  label: string;
  layer: string;
  x: number;
  y: number;
  summary: string;
  tradeoff: string;
}

export const SYSTEM_ARCHITECTURE_MODULE_ID = 'system-architecture';

export const ARCHITECTURE_NODES: readonly ArchitectureNodeSpec[] = [
  {
    id: 'client-browser',
    label: 'Next.js Client',
    layer: 'Edge / UI',
    x: 70,
    y: 120,
    summary: 'Streams RSC HTML shell with Suspense, code-split drawers, and AI data streams.',
    tradeoff: 'Minimizes JS parse overhead while keeping interactive reader state local.'
  },
  {
    id: 'caddy-proxy',
    label: 'Caddy Edge',
    layer: 'Reverse Proxy',
    x: 225,
    y: 120,
    summary: 'Terminates TLS, enforces body limits, and disables buffering on /api/ai/tutor SSE.',
    tradeoff: 'Requires flush_interval -1 so LLM tokens stream without proxy buffering.'
  },
  {
    id: 'hono-api',
    label: 'Hono API',
    layer: 'Application',
    x: 385,
    y: 120,
    summary: 'Enforces Better Auth RBAC, idempotency locks, Zod validation, and tool orchestration.',
    tradeoff: 'Stateless horizontal scaling; delegates heavy work to BullMQ queues.'
  },
  {
    id: 'redis-lua',
    label: 'Redis / Valkey',
    layer: 'Cache & Limits',
    x: 550,
    y: 45,
    summary: 'Atomic Lua sliding-window rate limits, quota reservations, RAG cache, and BullMQ broker.',
    tradeoff: 'Uses noeviction memory policy so queued jobs are never silently dropped.'
  },
  {
    id: 'pgvector-db',
    label: 'Postgres + pgvector',
    layer: 'Primary Store',
    x: 550,
    y: 120,
    summary: 'ACID transactions, HNSW 1536-dim vector index, and GIN tsvector hybrid RRF retrieval.',
    tradeoff: 'Course-scoped WHERE clause guarantees strict multi-course tenant isolation.'
  },
  {
    id: 'bullmq-worker',
    label: 'BullMQ Workers',
    layer: 'Async Queue',
    x: 550,
    y: 195,
    summary: 'Handles chunking/embedding, thread titling, rolling summaries, and lifecycle alerts.',
    tradeoff: 'Keeps user-facing writes fast with exponential backoff retries.'
  },
  {
    id: 'openrouter-llm',
    label: 'OpenRouter LLM',
    layer: 'Inference',
    x: 720,
    y: 120,
    summary: 'Routes primary & fallback chat/embedding models with token spend reconciliation.',
    tradeoff: 'Guarded by 90s stream abort timeout and monthly spend circuit breaker.'
  }
];

export const ARCHITECTURE_VISIBLE_NODE_IDS = ARCHITECTURE_NODES.map((n) => n.id);

const ARCHITECTURE_EDGES: ReadonlyArray<[string, string]> = [
  ['client-browser', 'caddy-proxy'],
  ['caddy-proxy', 'hono-api'],
  ['hono-api', 'redis-lua'],
  ['hono-api', 'pgvector-db'],
  ['hono-api', 'bullmq-worker'],
  ['hono-api', 'openrouter-llm'],
  ['bullmq-worker', 'pgvector-db'],
  ['bullmq-worker', 'openrouter-llm']
];

const NODE_BY_ID = new Map(ARCHITECTURE_NODES.map((node) => [node.id, node]));

export function InteractiveArchitecturePanel({
  onAskAboutNode,
  onClose
}: {
  onAskAboutNode: (nodeId: string, prompt: string) => void;
  onClose: () => void;
}) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>('pgvector-db');
  const [aiFocusReason, setAiFocusReason] = useState<string | null>(null);

  useTutor3dFocusListener((detail) => {
    if (NODE_BY_ID.has(detail.nodeId)) {
      setSelectedNodeId(detail.nodeId);
      setAiFocusReason(detail.reason ?? 'Highlighted by AI Tutor');
    }
  });

  const activeNode = NODE_BY_ID.get(selectedNodeId) ?? ARCHITECTURE_NODES[0]!;

  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-black/12 bg-[#101113] text-[#eceae4] dark:border-white/12">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#60a5fa]" strokeWidth={1.5} />
          <span className="text-xs font-medium">
            System architecture map
          </span>
          <Badge variant="accent">Tutor linked</Badge>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close architecture map"
          className="cursor-pointer rounded-md p-1 text-[#848078] hover:bg-white/10 hover:text-[#eceae4]"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="code-scroll overflow-x-auto px-3 py-4">
        <p className="mb-2 text-center font-mono text-xs text-[#848078] sm:hidden">
          Scroll horizontally to inspect all nodes
        </p>
        <svg
          viewBox="0 0 800 240"
          className="mx-auto h-52 min-w-[640px] w-full"
          role="img"
          aria-label="Interactive system architecture topology"
        >
          {ARCHITECTURE_EDGES.map(([fromId, toId]) => {
            const from = NODE_BY_ID.get(fromId);
            const to = NODE_BY_ID.get(toId);
            if (!from || !to) return null;
            const highlighted =
              selectedNodeId === fromId || selectedNodeId === toId;
            return (
              <line
                key={`${fromId}-${toId}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={highlighted ? '#818cf8' : '#3f3f46'}
                strokeWidth={highlighted ? 2.2 : 1.3}
                strokeDasharray={highlighted ? '5 4' : undefined}
              />
            );
          })}

          {ARCHITECTURE_NODES.map((node) => {
            const isSelected = node.id === selectedNodeId;
            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onClick={() => {
                  setSelectedNodeId(node.id);
                  setAiFocusReason(null);
                }}
                className="cursor-pointer outline-none focus-visible:opacity-95"
                role="button"
                tabIndex={0}
                aria-label={`${node.label} (${node.layer})`}
                aria-pressed={isSelected}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedNodeId(node.id);
                    setAiFocusReason(null);
                  }
                }}
              >
                {isSelected && (
                  <rect
                    x={-64}
                    y={-26}
                    width={128}
                    height={52}
                    rx={12}
                    fill="none"
                    stroke="#818cf8"
                    strokeWidth={2}
                    opacity={0.75}
                  />
                )}
                <rect
                  x={-58}
                  y={-21}
                  width={116}
                  height={42}
                  rx={9}
                  fill={isSelected ? '#312e81' : '#18181b'}
                  stroke={isSelected ? '#a5b4fc' : '#3f3f46'}
                  strokeWidth={1.4}
                />
                <text
                  y={-3}
                  textAnchor="middle"
                  fill={isSelected ? '#e0e7ff' : '#f4f4f5'}
                  fontSize="10.5"
                  fontWeight="600"
                >
                  {node.label}
                </text>
                <text
                  y={11}
                  textAnchor="middle"
                  fill={isSelected ? '#a5b4fc' : '#a1a1aa'}
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  {node.layer}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-col justify-between gap-3 border-t border-zinc-800 bg-zinc-900/80 px-4 py-3 sm:flex-row sm:items-center">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
            <span className="text-xs font-semibold text-zinc-100">
              {activeNode.label}
            </span>
            <span className="font-mono text-[10px] text-zinc-400">
              nodeId: {activeNode.id}
            </span>
            {aiFocusReason && (
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                AI Focus: {aiFocusReason}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-300">{activeNode.summary}</p>
          <p className="text-[11px] text-zinc-400">
            <strong className="text-zinc-300">Trade-off:</strong> {activeNode.tradeoff}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() =>
            onAskAboutNode(
              activeNode.id,
              `Explain the role, bottlenecks, and production trade-offs of the "${activeNode.label}" node (${activeNode.id}) in this architecture.`
            )
          }
          className="shrink-0"
        >
          <MessageSquareText className="h-4 w-4" strokeWidth={1.5} />
          Ask tutor
        </Button>
      </div>
    </div>
  );
}
