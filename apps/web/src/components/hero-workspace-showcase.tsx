'use client';

import {
  BookOpen,
  FileCheck2,
  GitPullRequest,
  MessageSquareText,
  Pause,
  Play
} from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

type SceneId = 'workbench' | 'quiz' | 'lab';
type HighlightTarget = 'filter' | 'ranking';

interface GuidedBeat {
  scene: SceneId;
  citation?: HighlightTarget;
}

const GUIDED_BEATS: ReadonlyArray<GuidedBeat> = [
  { scene: 'workbench', citation: 'filter' },
  { scene: 'workbench', citation: 'ranking' },
  { scene: 'quiz' },
  { scene: 'lab' }
];

const BEAT_DURATION_MS = 4200;

const SCENES: ReadonlyArray<{ id: SceneId; label: string; shortLabel: string; path: string }> = [
  {
    id: 'workbench',
    label: 'Playbook & tutor',
    shortLabel: 'Tutor',
    path: '02 / hnsw-filtering.md'
  },
  {
    id: 'quiz',
    label: 'Mastery check',
    shortLabel: 'Quiz',
    path: '02 / architect-check'
  },
  {
    id: 'lab',
    label: 'Lab review',
    shortLabel: 'Lab',
    path: 'labs / api-starter / PR #42'
  }
];

const SQL_LINES: ReadonlyArray<{ num: string; code: string; group: HighlightTarget | 'base' }> = [
  { num: '01', code: 'SELECT content, 1 - (embedding <=> $vec) AS score', group: 'ranking' },
  { num: '02', code: 'FROM chapter_chunks', group: 'base' },
  { num: '03', code: 'WHERE course_id = $courseId::uuid', group: 'filter' },
  { num: '04', code: 'ORDER BY embedding <=> $vec ASC LIMIT 7;', group: 'ranking' }
];

const QUIZ_OPTIONS = [
  {
    key: 'A',
    label: 'Filter course_id in application memory after top-k search',
    correct: false,
    feedback:
      'Post-filtering can drop results below k and leaks cross-course neighbors into candidate ranking.'
  },
  {
    key: 'B',
    label: 'Filter WHERE course_id = $courseId before cosine distance ranking',
    correct: true,
    feedback:
      'Correct. Grounded in [Ch 02 · §Filter]: scoping candidates by course_id enforces tenant isolation before ranking.'
  },
  {
    key: 'C',
    label: 'Drop the HNSW index and scan all chunks sequentially',
    correct: false,
    feedback:
      'Sequential scans grow linearly with catalog size and break latency budgets under concurrent load.'
  }
] as const;

const LAB_DELIVERABLES = [
  'Parameterized Zod validation and typed error envelope',
  'Idempotent checkout route with Redis lock tests passing',
  'Health readiness probe with pool saturation metrics'
] as const;

function AnimatedCheckMark({ delayMs = 0 }: { delayMs?: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="mt-0.5 h-4 w-4 shrink-0 text-[#15803d] dark:text-[#4ade80]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M3.25 8.5L6.5 11.75L12.75 4.75"
        className="ts-stroke-draw"
        style={
          {
            '--ts-dash': 18,
            '--ts-draw-ms': '320ms',
            '--ts-delay': `${delayMs}ms`
          } as CSSProperties
        }
      />
    </svg>
  );
}

export function HeroWorkspaceShowcase() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [beatIndex, setBeatIndex] = useState(0);
  const [activeScene, setActiveScene] = useState<SceneId>('workbench');
  const [activeCitation, setActiveCitation] = useState<HighlightTarget>('filter');
  const [selectedOption, setSelectedOption] = useState<string>('B');
  const [isVisible, setIsVisible] = useState(true);
  const [isHoveredOrFocused, setIsHoveredOrFocused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const isRunning = isVisible && !isHoveredOrFocused && !userPaused && !reducedMotion;

  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const timer = window.setTimeout(() => {
      const nextIndex = (beatIndex + 1) % GUIDED_BEATS.length;
      const nextBeat = GUIDED_BEATS[nextIndex] ?? GUIDED_BEATS[0]!;
      setBeatIndex(nextIndex);
      setActiveScene(nextBeat.scene);
      if (nextBeat.citation) {
        setActiveCitation(nextBeat.citation);
      }
      if (nextBeat.scene === 'quiz') {
        setSelectedOption('B');
      }
    }, BEAT_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [beatIndex, isRunning]);

  function handleSelectScene(sceneId: SceneId) {
    setUserPaused(true);
    setActiveScene(sceneId);
    const matchingBeat = GUIDED_BEATS.findIndex((b) => b.scene === sceneId);
    if (matchingBeat >= 0) {
      setBeatIndex(matchingBeat);
    }
  }

  function handleSelectCitation(target: HighlightTarget) {
    setUserPaused(true);
    setActiveScene('workbench');
    setActiveCitation(target);
    setBeatIndex(target === 'filter' ? 0 : 1);
  }

  function handleSelectQuizOption(optionKey: string) {
    setUserPaused(true);
    setSelectedOption(optionKey);
  }

  const currentScene = SCENES.find((s) => s.id === activeScene) ?? SCENES[0]!;
  const chosenQuiz = QUIZ_OPTIONS.find((opt) => opt.key === selectedOption) ?? QUIZ_OPTIONS[1];
  const traceLabel =
    activeCitation === 'filter' ? 'line 03 -> §Filter' : 'lines 01, 04 -> §Ranking';

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setIsHoveredOrFocused(true)}
      onMouseLeave={() => setIsHoveredOrFocused(false)}
      onFocusCapture={() => setIsHoveredOrFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsHoveredOrFocused(false);
        }
      }}
      className="overflow-hidden rounded-2xl border border-black/12 bg-[#fdfcf9] shadow-[0_8px_24px_rgba(26,25,23,0.06)] dark:border-white/12 dark:bg-[#1b1d20] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Workbench top chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 bg-[#f2efe9] px-4 py-2.5 dark:border-white/10 dark:bg-[#101113]">
        <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-[#57534e] dark:text-[#a4a096]">
          <BookOpen
            className="h-4 w-4 shrink-0 text-[#6f6a63] dark:text-[#848078]"
            strokeWidth={1.5}
          />
          <span className="truncate">{currentScene.path}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="tablist"
            aria-label="Workbench preview modes"
            className="inline-flex rounded-lg border border-black/10 bg-[#fdfcf9] p-0.5 dark:border-white/10 dark:bg-[#1b1d20]"
          >
            {SCENES.map((scene) => {
              const active = scene.id === activeScene;
              return (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectScene(scene.id)}
                  className={`relative cursor-pointer overflow-hidden rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]'
                      : 'text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                  }`}
                >
                  <span className="sm:hidden">{scene.shortLabel}</span>
                  <span className="hidden sm:inline">{scene.label}</span>
                  {active && isRunning && (
                    <span
                      key={`${scene.id}-${beatIndex}`}
                      aria-hidden="true"
                      className="ts-step-progress absolute inset-x-1 bottom-0 h-[1.5px] rounded-full bg-[#1d4ed8] dark:bg-[#60a5fa]"
                      style={{ '--ts-duration': `${BEAT_DURATION_MS}ms` } as CSSProperties}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setUserPaused((prev) => !prev)}
            aria-label={userPaused ? 'Play guided walkthrough' : 'Pause guided walkthrough'}
            title={userPaused ? 'Play walkthrough' : 'Pause walkthrough'}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-black/10 bg-[#fdfcf9] text-[#6f6a63] transition-colors hover:text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#848078] dark:hover:text-[#eceae4]"
          >
            {userPaused ? (
              <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Pause className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {/* Workbench body */}
      <div className="p-4 sm:p-5">
        {activeScene === 'workbench' && (
          <div className="ts-fade-shift space-y-2.5">
            {/* Playbook chapter excerpt */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs text-[#6f6a63] dark:text-[#848078]">
                <span className="font-mono tabular-nums">Chapter 02 · Vector filtering</span>
                <span className="font-mono tabular-nums">6 min read</span>
              </div>
              <p className="text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                Scope vector candidates by{' '}
                <code className="rounded border border-black/10 bg-[#f2efe9] px-1.5 py-0.5 font-mono text-xs text-[#1a1917] dark:border-white/10 dark:bg-[#24262b] dark:text-[#eceae4]">
                  course_id
                </code>{' '}
                before cosine distance ranking so context never crosses courses.
              </p>

              {/* Code frame with interactive citation highlight */}
              <div className="code-scroll overflow-x-auto rounded-lg border border-black/10 bg-[#101113] py-3 font-mono text-xs leading-6 text-[#eceae4] dark:border-white/10">
                {SQL_LINES.map((line) => {
                  const isHighlighted = line.group === activeCitation;
                  return (
                    <div
                      key={line.num}
                      className={`flex items-baseline gap-3 border-l-2 px-3.5 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isHighlighted
                          ? 'border-[#60a5fa] bg-[#60a5fa]/12 text-white'
                          : 'border-transparent text-[#a4a096]'
                      }`}
                    >
                      <span
                        className={`select-none tabular-nums transition-colors duration-200 ${
                          isHighlighted ? 'text-[#93c5fd]' : 'text-[#848078]'
                        }`}
                      >
                        {line.num}
                      </span>
                      <span className="whitespace-pre">{line.code}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Topic-driven SVG RAG Citation Trace Connector */}
            <div className="flex items-center justify-between gap-3 px-2 py-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <svg
                  key={`trace-${activeCitation}`}
                  viewBox="0 0 44 18"
                  aria-hidden="true"
                  className="h-4 w-11 shrink-0 text-[#1d4ed8] dark:text-[#60a5fa]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path
                    d="M3 1v8a3 3 0 0 0 3 3h32"
                    className="ts-stroke-draw"
                    style={{ '--ts-dash': 52, '--ts-draw-ms': '420ms' } as CSSProperties}
                  />
                  <path
                    d="M34 8.5L38 12l-4 3.5"
                    className="ts-stroke-draw"
                    style={
                      {
                        '--ts-dash': 12,
                        '--ts-draw-ms': '200ms',
                        '--ts-delay': '260ms'
                      } as CSSProperties
                    }
                  />
                </svg>
                <span
                  key={`label-${activeCitation}`}
                  className="ts-fade-shift truncate font-mono text-xs text-[#1d4ed8] tabular-nums dark:text-[#93c5fd]"
                >
                  Grounded citation · {traceLabel}
                </span>
              </div>
              <span className="hidden font-mono text-xs text-[#6f6a63] sm:inline dark:text-[#848078]">
                pgvector HNSW
              </span>
            </div>

            {/* Cited tutor response */}
            <div className="rounded-xl border border-black/10 bg-[#f2efe9]/70 p-3.5 dark:border-white/10 dark:bg-[#151618]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1a1917] dark:text-[#eceae4]">
                  <MessageSquareText
                    className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]"
                    strokeWidth={1.5}
                  />
                  Course tutor
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectCitation('filter')}
                    className={`cursor-pointer rounded border px-2 py-0.5 font-mono text-xs transition-colors ${
                      activeCitation === 'filter'
                        ? 'border-[#1d4ed8]/30 bg-[#1d4ed8]/10 text-[#1d4ed8] dark:border-[#60a5fa]/35 dark:bg-[#60a5fa]/15 dark:text-[#93c5fd]'
                        : 'border-black/10 bg-[#fdfcf9] text-[#6f6a63] hover:text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#848078] dark:hover:text-[#eceae4]'
                    }`}
                  >
                    [Ch 02 · §Filter]
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectCitation('ranking')}
                    className={`cursor-pointer rounded border px-2 py-0.5 font-mono text-xs transition-colors ${
                      activeCitation === 'ranking'
                        ? 'border-[#1d4ed8]/30 bg-[#1d4ed8]/10 text-[#1d4ed8] dark:border-[#60a5fa]/35 dark:bg-[#60a5fa]/15 dark:text-[#93c5fd]'
                        : 'border-black/10 bg-[#fdfcf9] text-[#6f6a63] hover:text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#848078] dark:hover:text-[#eceae4]'
                    }`}
                  >
                    [Ch 02 · §Ranking]
                  </button>
                </div>
              </div>
              <p
                key={activeCitation}
                className="ts-fade-shift text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]"
              >
                {activeCitation === 'filter'
                  ? 'Filtering by course_id in line 03 restricts the candidate set before nearest-neighbor ranking so chunks from other playbooks cannot leak into answers.'
                  : 'Lines 01 and 04 compute cosine similarity via <=> and cap retrieval to 7 chunks, keeping prompt context deterministic and within latency budgets.'}
              </p>
            </div>
          </div>
        )}

        {activeScene === 'quiz' && (
          <div className="ts-fade-shift space-y-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#6f6a63] dark:text-[#848078]">
              <span className="font-mono">Architect check · Question 2 of 4</span>
              <span className="font-mono tabular-nums">Grounded in Ch 02</span>
            </div>
            <p className="text-sm font-medium leading-snug text-[#1a1917] dark:text-[#eceae4]">
              Why should multi-course vector queries filter by course_id in SQL instead of after top-k retrieval?
            </p>
            <div className="space-y-2">
              {QUIZ_OPTIONS.map((option) => {
                const selected = option.key === selectedOption;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => handleSelectQuizOption(option.key)}
                    className={`flex w-full cursor-pointer items-start justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs leading-relaxed transition-colors ${
                      selected
                        ? option.correct
                          ? 'border-[#15803d]/35 bg-[#eef7f0] text-[#1a1917] dark:border-[#4ade80]/30 dark:bg-[#4ade80]/10 dark:text-[#eceae4]'
                          : 'border-[#b91c1c]/35 bg-[#fef2f2] text-[#1a1917] dark:border-[#f87171]/30 dark:bg-[#f87171]/10 dark:text-[#eceae4]'
                        : 'border-black/10 bg-[#fdfcf9] text-[#57534e] hover:bg-[#f2efe9] dark:border-white/10 dark:bg-[#151618] dark:text-[#a4a096] dark:hover:bg-[#24262b]'
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      <span className="font-mono font-medium">{option.key}.</span>
                      <span>{option.label}</span>
                    </span>
                    {selected && option.correct && <AnimatedCheckMark delayMs={80} />}
                  </button>
                );
              })}
            </div>
            <div
              key={selectedOption}
              className="ts-fade-shift border-l-2 border-[#1d4ed8] pl-3 text-xs leading-relaxed text-[#57534e] dark:border-[#60a5fa] dark:text-[#a4a096]"
            >
              {chosenQuiz.feedback}
            </div>
          </div>
        )}

        {activeScene === 'lab' && (
          <div className="ts-fade-shift space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-[#1a1917] dark:text-[#eceae4]">
                <GitPullRequest
                  className="h-4 w-4 text-[#6f6a63] dark:text-[#848078]"
                  strokeWidth={1.5}
                />
                production-api-starter · Lab 01
              </span>
              <span className="rounded-md border border-[#15803d]/25 bg-[#eef7f0] px-2 py-0.5 font-mono text-xs text-[#15803d] dark:border-[#4ade80]/25 dark:bg-[#4ade80]/10 dark:text-[#86efac]">
                Passed · 18h review
              </span>
            </div>

            <ul className="divide-y divide-black/8 rounded-xl border border-black/10 bg-[#f2efe9]/50 dark:divide-white/8 dark:border-white/10 dark:bg-[#151618]">
              {LAB_DELIVERABLES.map((deliverable, idx) => (
                <li
                  key={deliverable}
                  className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs leading-relaxed text-[#1a1917] dark:text-[#eceae4]"
                >
                  <AnimatedCheckMark delayMs={idx * 160} />
                  <span>{deliverable}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1d4ed8]/25 bg-[#fdfcf9] px-3.5 py-2.5 dark:border-[#60a5fa]/30 dark:bg-[#151618]">
              <div className="flex items-center gap-2 text-xs text-[#57534e] dark:text-[#a4a096]">
                <FileCheck2
                  className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]"
                  strokeWidth={1.5}
                />
                <span>Credential issued on lab pass</span>
              </div>
              <span className="font-mono text-xs font-medium text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                TS-2026-9F2A
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
