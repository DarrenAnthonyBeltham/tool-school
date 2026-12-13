'use client';

import { Award, CheckCircle2, FileCheck2, GitPullRequest, Sparkles, Terminal, Zap } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';

type SceneId = 'rag' | 'quiz' | 'lab';

const SCENES: Array<{ id: SceneId; label: string; path: string; badge: string }> = [
  {
    id: 'rag',
    label: 'Cited AI Tutor',
    path: 'learn / rag-architecture / 02-hnsw',
    badge: 'pgvector · 0.94 match'
  },
  {
    id: 'quiz',
    label: 'Auto-Quiz',
    path: 'learn / rag-architecture / quiz-architect',
    badge: 'Architect Mode · 100%'
  },
  {
    id: 'lab',
    label: 'Lab Review',
    path: 'labs / production-api / review-passed',
    badge: '48h SLA · Passed'
  }
];

const SCENE_DURATION_MS = 5600;
const TUTOR_TOKENS =
  'Pre-filtering by course_id enforces strict tenant isolation before HNSW cosine ranking—zero cross-course leakage.';

export function HeroWorkspaceShowcase() {
  const [activeScene, setActiveScene] = useState<SceneId>('rag');
  const [isPaused, setIsPaused] = useState(false);
  const [typedLength, setTypedLength] = useState(TUTOR_TOKENS.length);
  const [checkedCount, setCheckedCount] = useState(3);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Auto-cycle scenes unless user hovers/focuses
  useEffect(() => {
    if (isPaused) {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveScene((current) => {
        const idx = SCENES.findIndex((s) => s.id === current);
        return SCENES[(idx + 1) % SCENES.length]?.id ?? 'rag';
      });
    }, SCENE_DURATION_MS);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  // Kinetic token streaming when entering RAG scene
  useEffect(() => {
    if (activeScene !== 'rag') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setTypedLength(TUTOR_TOKENS.length);
      return;
    }

    setTypedLength(12);
    const interval = window.setInterval(() => {
      setTypedLength((prev) => {
        if (prev >= TUTOR_TOKENS.length) {
          window.clearInterval(interval);
          return TUTOR_TOKENS.length;
        }
        return Math.min(TUTOR_TOKENS.length, prev + 3);
      });
    }, 28);

    return () => window.clearInterval(interval);
  }, [activeScene]);

  // Sequential deliverable checklist reveal when entering Lab scene
  useEffect(() => {
    if (activeScene !== 'lab') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setCheckedCount(3);
      return;
    }

    setCheckedCount(0);
    const t1 = window.setTimeout(() => setCheckedCount(1), 350);
    const t2 = window.setTimeout(() => setCheckedCount(2), 900);
    const t3 = window.setTimeout(() => setCheckedCount(3), 1450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [activeScene]);

  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    const node = stageRef.current;
    if (!node || window.innerWidth < 1024) {
      return;
    }
    const rect = node.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 4.5).toFixed(2)),
      ry: Number((px * 5).toFixed(2))
    });
  }

  function handleMouseLeave() {
    setIsPaused(false);
    setTilt({ rx: 0, ry: 0 });
  }

  const currentMeta = SCENES.find((s) => s.id === activeScene) ?? SCENES[0]!;

  return (
    <div
      ref={stageRef}
      onMouseEnter={() => setIsPaused(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative mx-auto w-full max-w-2xl lg:max-w-none"
    >
      {/* Ambient glow behind workspace frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-[28px] bg-gradient-to-tr from-indigo-500/25 via-violet-500/20 to-emerald-500/20 opacity-80 blur-2xl dark:from-indigo-500/30 dark:via-violet-500/25 dark:to-emerald-500/20"
      />

      {/* Floating top-right live telemetry chip */}
      <div className="animate-float pointer-events-none absolute -right-3 -top-4 z-20 hidden items-center gap-2 rounded-full border border-indigo-400/30 bg-zinc-900/95 px-3 py-1.5 shadow-xl shadow-black/30 backdrop-blur-md xl:flex">
        <span className="relative flex h-2 w-2">
          <span className="animate-pulse-halo absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        <span className="font-mono text-[11px] font-medium text-zinc-100">
          {currentMeta.badge}
        </span>
      </div>

      {/* Floating bottom-left credential chip */}
      <div className="animate-float-delayed pointer-events-none absolute -bottom-4 -left-3 z-20 hidden items-center gap-2 rounded-xl border border-emerald-400/25 bg-zinc-900/95 px-3 py-2 shadow-xl shadow-black/30 backdrop-blur-md xl:flex">
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
          <Award className="h-3.5 w-3.5" />
        </span>
        <div className="leading-tight">
          <p className="font-mono text-[10px] font-semibold text-emerald-300">
            VERIFIED CREDENTIAL
          </p>
          <p className="font-mono text-[10px] text-zinc-400">TS-2026-HNSW.PDF</p>
        </div>
      </div>

      {/* Main 3D-tilted Interactive Stage */}
      <div
        style={{
          transform: `perspective(1200px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
        }}
        className="relative overflow-hidden rounded-2xl border border-zinc-800/95 bg-zinc-950 p-1 shadow-2xl shadow-indigo-950/30 ring-1 ring-white/10"
      >
        {/* Window Chrome */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800/90 px-3.5 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
            </span>
            <span className="ml-1 truncate font-mono text-[11px] text-zinc-400">
              {currentMeta.path}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            Live Preview
          </span>
        </div>

        {/* Interactive Scene Switcher Pills */}
        <div
          role="tablist"
          aria-label="Interactive workspace preview modes"
          className="grid grid-cols-3 gap-1 border-b border-zinc-800/80 bg-zinc-900/60 p-1.5"
        >
          {SCENES.map((scene) => {
            const active = scene.id === activeScene;
            return (
              <button
                key={scene.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveScene(scene.id);
                  setIsPaused(true);
                }}
                className={`relative cursor-pointer overflow-hidden rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                  active
                    ? 'bg-zinc-800 text-white shadow-xs'
                    : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
                }`}
              >
                <span className="relative z-10 flex items-center justify-center gap-1.5 truncate">
                  {scene.id === 'rag' && <Sparkles className="h-3 w-3 text-indigo-400" />}
                  {scene.id === 'quiz' && <Zap className="h-3 w-3 text-amber-400" />}
                  {scene.id === 'lab' && <GitPullRequest className="h-3 w-3 text-emerald-400" />}
                  <span className="truncate">{scene.label}</span>
                </span>
                {active && !isPaused && (
                  <span
                    key={`${scene.id}-bar`}
                    style={{
                      animation: `progress-fill-bar ${SCENE_DURATION_MS}ms linear forwards`,
                      transformOrigin: 'left'
                    }}
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Scene Canvas */}
        <div className="min-h-[258px] p-3 sm:min-h-[246px] sm:p-4">
          {activeScene === 'rag' && (
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative min-w-0 space-y-2.5 overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3.5 sm:col-span-7">
                <div
                  aria-hidden="true"
                  className="animate-beam-scan pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-transparent via-indigo-500/12 to-transparent"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[10px] uppercase tracking-wider text-indigo-300">
                    Chapter 02 · HNSW Isolation
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-500">1536-dim</span>
                </div>
                <pre className="code-scroll relative overflow-x-auto rounded-lg border border-zinc-800/90 bg-zinc-950/90 p-3 font-mono text-[11px] leading-[1.65] text-zinc-200">
                  <code>
                    <span className="text-indigo-400">SELECT</span> content,{'\n'}
                    {'  '}1 - (embedding &lt;=&gt; <span className="text-emerald-400">$vec</span>){' '}
                    <span className="text-indigo-400">AS</span> sim{'\n'}
                    <span className="text-indigo-400">FROM</span> chapter_chunks{'\n'}
                    <span className="text-indigo-400">WHERE</span> course_id ={' '}
                    <span className="text-emerald-400">$courseId</span>{'\n'}
                    <span className="text-indigo-400">ORDER BY</span> embedding &lt;=&gt;{' '}
                    <span className="text-emerald-400">$vec</span>{'\n'}
                    <span className="text-indigo-400">LIMIT</span>{' '}
                    <span className="text-amber-300">7</span>;
                  </code>
                </pre>
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3.5 sm:col-span-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Tutor
                    </span>
                    <span className="font-mono text-[10px] text-emerald-300">Streaming</span>
                  </div>
                  <p className="rounded-lg bg-zinc-900/90 p-2 text-[11px] text-zinc-300">
                    Why pre-filter by course_id?
                  </p>
                  <p className="min-h-[68px] text-[11px] leading-relaxed text-zinc-200">
                    {TUTOR_TOKENS.slice(0, typedLength)}
                    {typedLength < TUTOR_TOKENS.length && (
                      <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-indigo-400 align-middle" />
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-indigo-500/20 pt-2">
                  <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                    [Ch 02 · §HNSW]
                  </span>
                  <span className="font-mono text-[10px] text-emerald-300">0.94 match</span>
                </div>
              </div>
            </div>
          )}

          {activeScene === 'quiz' && (
            <div className="space-y-3 rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  <Zap className="h-3.5 w-3.5" />
                  Auto-Quiz · Architect Difficulty
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  Mastery +100%
                </span>
              </div>
              <p className="text-xs font-semibold leading-relaxed text-zinc-100 sm:text-sm">
                Which safeguard prevents cross-course context leakage during pgvector similarity
                search?
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <span>Filter WHERE course_id = $courseId before HNSW ordering</span>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-500">
                  Instruct the LLM prompt to ignore unrelated courses
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-800 pt-2.5 font-mono text-[10px] text-zinc-400">
                <span>Grounded in Chapter 02 · Score saved to progress</span>
                <span className="text-indigo-300">3/3 Correct</span>
              </div>
            </div>
          )}

          {activeScene === 'lab' && (
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-2.5 rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3.5 sm:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                    <Terminal className="h-3.5 w-3.5" />
                    Deliverable Checklist
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {checkedCount}/3 verified
                  </span>
                </div>
                {[
                  'Atomic Redis Lua rate-limit script',
                  'Constant-time HMAC webhook check',
                  'Course-scoped HNSW vector query'
                ].map((item, idx) => {
                  const done = checkedCount > idx;
                  return (
                    <div
                      key={item}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-all duration-300 ${
                        done
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-950/60 text-zinc-500'
                      }`}
                    >
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ${
                          done ? 'scale-100 text-emerald-400' : 'scale-75 text-zinc-600'
                        }`}
                      />
                      <span className="truncate">{item}</span>
                    </div>
                  );
                })}
              </div>

              <div className="shimmer-overlay relative flex flex-col justify-between overflow-hidden rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/50 via-zinc-900 to-indigo-950/40 p-3.5 sm:col-span-5">
                <div className="space-y-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                    Creator Review Passed
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-200">
                    Clean ACID transaction &amp; webhook signature tests. Ready for certificate.
                  </p>
                </div>
                <div className="mt-3 rounded-lg border border-white/10 bg-zinc-950/70 px-2.5 py-1.5 font-mono text-[10px] text-zinc-300">
                  ID: TS-2026-9F2A · Public PDF
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Telemetry */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/90 px-3.5 py-2 font-mono text-[10px] text-zinc-400 sm:px-4">
          <span className="truncate">Tools: getStudentProgress() · getChapterOutline()</span>
          <span className="shrink-0 text-indigo-300">Click tabs to explore</span>
        </div>
      </div>
    </div>
  );
}
