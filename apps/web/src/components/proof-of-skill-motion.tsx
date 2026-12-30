'use client';

import { Pause, Play } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

const STAGE_DURATION_MS = 4400;

const STAGES = [
  {
    index: '01',
    shortLabel: 'Chapters & quiz',
    title: 'Read structured playbooks with cited tutoring',
    description:
      'Work through technical Markdown chapters and attached PDFs with an AI tutor scoped strictly to the current course, citing exact chapter sections on every response.'
  },
  {
    index: '02',
    shortLabel: 'Code review passed',
    title: 'Submit real repositories for human code review',
    description:
      'Complete deliverable checklists in your own Git repository, attach a live deployment URL, and receive line-level feedback from the course author within 48 hours.'
  },
  {
    index: '03',
    shortLabel: 'Author signed',
    title: 'Publish verifiable proof-of-work credentials',
    description:
      'Once chapters and labs pass review, generate a downloadable PDF credential and public verification URL linked directly to your reviewed builds.'
  }
] as const;

function CredentialSealSvg({ signed }: { signed: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        signed
          ? 'border-[#15803d]/35 bg-[#eef7f0] text-[#15803d] dark:border-[#4ade80]/35 dark:bg-[#4ade80]/10 dark:text-[#4ade80]'
          : 'border-black/10 bg-[#fdfcf9] text-[#6f6a63] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#848078]'
      }`}
    >
      <svg
        viewBox="0 0 28 28"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Outer archival seal ring */}
        <circle
          cx="14"
          cy="14"
          r="10.5"
          strokeDasharray="2 2.5"
          className={signed ? 'opacity-65' : 'opacity-35'}
        />
        {/* Inner stamp ring */}
        <circle cx="14" cy="14" r="7.5" className={signed ? 'opacity-100' : 'opacity-50'} />
        {/* Author sign-off stroke draws when Stage 03 activates */}
        {signed ? (
          <path
            key="signed-stroke"
            d="M10.4 14.3l2.4 2.4 4.9-5.2"
            className="ts-stroke-draw"
            style={{ '--ts-dash': 16, '--ts-draw-ms': '420ms' } as CSSProperties}
          />
        ) : (
          <path d="M11 14h6" className="opacity-45" />
        )}
      </svg>
    </span>
  );
}

function VerificationTick({
  verified,
  animateKey
}: {
  verified: boolean;
  animateKey: string;
}) {
  if (!verified) {
    return (
      <span
        aria-hidden="true"
        className="flex h-4 w-4 shrink-0 items-center justify-center"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-black/20 dark:bg-white/20" />
      </span>
    );
  }

  return (
    <svg
      key={animateKey}
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="h-4 w-4 shrink-0 text-[#15803d] dark:text-[#4ade80]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M3.25 8.5L6.5 11.75L12.75 4.75"
        className="ts-stroke-draw"
        style={{ '--ts-dash': 18, '--ts-draw-ms': '340ms' } as CSSProperties}
      />
    </svg>
  );
}

export function ProofOfSkillMotionSection() {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [activeStage, setActiveStage] = useState<0 | 1 | 2>(2);
  const [isVisible, setIsVisible] = useState(false);
  const [hasEnteredView, setHasEnteredView] = useState(false);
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
    const node = sectionRef.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? false;
        setIsVisible(visible);
        if (visible && !hasEnteredView) {
          setHasEnteredView(true);
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setActiveStage(0);
          }
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasEnteredView]);

  const isRunning = isVisible && !isHoveredOrFocused && !userPaused && !reducedMotion;

  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const timer = window.setTimeout(() => {
      setActiveStage((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, STAGE_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [activeStage, isRunning]);

  const labVerified = activeStage >= 1;
  const credentialSigned = activeStage === 2;
  const currentStage = STAGES[activeStage] ?? STAGES[2];

  const verificationLabel =
    activeStage === 0
      ? 'Chapters verified'
      : activeStage === 1
        ? 'Lab passed · Signing'
        : 'Author signed';

  return (
    <div
      ref={sectionRef}
      onMouseEnter={() => setIsHoveredOrFocused(true)}
      onMouseLeave={() => setIsHoveredOrFocused(false)}
      onFocusCapture={() => setIsHoveredOrFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setIsHoveredOrFocused(false);
        }
      }}
      className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10"
    >
      {/* Left: Synchronized interactive editorial process list */}
      <div className="divide-y divide-black/10 border-y border-black/10 lg:col-span-7 dark:divide-white/10 dark:border-white/10">
        {STAGES.map((stage, idx) => {
          const isActive = idx === activeStage;
          return (
            <button
              key={stage.index}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setUserPaused(true);
                setActiveStage(idx as 0 | 1 | 2);
              }}
              className={`relative block w-full cursor-pointer text-left transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isActive
                  ? 'bg-[#f2efe9]/75 dark:bg-[#1b1d20]/80'
                  : 'hover:bg-[#f2efe9]/40 dark:hover:bg-[#1b1d20]/40'
              }`}
            >
              <div className="grid gap-3 px-3 py-6 sm:grid-cols-[3.5rem_1fr] sm:gap-4 sm:px-4">
                <div className="flex items-start">
                  <span
                    className={`border-l-2 pl-2.5 font-mono text-xs font-medium tabular-nums transition-colors duration-200 ${
                      isActive
                        ? 'border-[#1d4ed8] text-[#1d4ed8] dark:border-[#60a5fa] dark:text-[#93c5fd]'
                        : 'border-black/15 text-[#6f6a63] dark:border-white/15 dark:text-[#848078]'
                    }`}
                  >
                    {stage.index}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3
                    className={`text-base font-medium transition-colors duration-200 ${
                      isActive
                        ? 'text-[#1a1917] dark:text-[#eceae4]'
                        : 'text-[#57534e] dark:text-[#a4a096]'
                    }`}
                  >
                    {stage.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                    {stage.description}
                  </p>
                </div>
              </div>

              {isActive && isRunning && (
                <span
                  key={`stage-bar-${activeStage}`}
                  aria-hidden="true"
                  className="ts-step-progress absolute inset-x-0 bottom-0 h-[1.5px] bg-[#1d4ed8] dark:bg-[#60a5fa]"
                  style={{ '--ts-duration': `${STAGE_DURATION_MS}ms` } as CSSProperties}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Right: Moment 2 — Synchronized Press-Grade Credential & Lab Rubric Sheet */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-black/12 bg-[#fdfcf9] p-2 shadow-[0_8px_24px_rgba(26,25,23,0.06)] dark:border-white/12 dark:bg-[#1b1d20] dark:shadow-none">
          <div className="rounded-xl border border-black/10 bg-[#f8f6f1] p-5 dark:border-white/10 dark:bg-[#151618]">
            {/* Header + Drawn Press Verification Seal */}
            <div className="flex items-start justify-between gap-3 border-b border-black/10 pb-4 dark:border-white/10">
              <div className="space-y-1">
                <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                  Tool School Credential
                </p>
                <p className="font-display text-xl font-normal text-[#1a1917] dark:text-[#eceae4]">
                  Production API Starter Kit
                </p>
              </div>
              <CredentialSealSvg signed={credentialSigned} />
            </div>

            {/* Live Verification Metadata Grid */}
            <dl className="grid grid-cols-2 gap-3 border-b border-black/10 py-4 text-xs dark:border-white/10">
              <div
                className={`rounded-lg border-l-2 py-1 pl-2.5 transition-colors duration-200 ${
                  credentialSigned
                    ? 'border-[#1d4ed8] bg-[#1d4ed8]/[0.05] dark:border-[#60a5fa] dark:bg-[#60a5fa]/[0.08]'
                    : 'border-transparent'
                }`}
              >
                <dt className="text-[#6f6a63] dark:text-[#848078]">Credential ID</dt>
                <dd className="mt-1 font-mono font-medium text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                  TS-2026-9F2A
                </dd>
              </div>

              <div
                className={`rounded-lg border-l-2 py-1 pl-2.5 transition-colors duration-200 ${
                  credentialSigned
                    ? 'border-[#15803d] bg-[#15803d]/[0.06] dark:border-[#4ade80] dark:bg-[#4ade80]/[0.08]'
                    : 'border-transparent'
                }`}
              >
                <dt className="text-[#6f6a63] dark:text-[#848078]">Verification</dt>
                <dd
                  key={verificationLabel}
                  className={`ts-fade-shift mt-1 font-mono font-medium ${
                    credentialSigned
                      ? 'text-[#15803d] dark:text-[#4ade80]'
                      : 'text-[#1d4ed8] dark:text-[#93c5fd]'
                  }`}
                >
                  {verificationLabel}
                </dd>
              </div>

              <div
                className={`rounded-lg border-l-2 py-1 pl-2.5 transition-colors duration-200 ${
                  activeStage === 0
                    ? 'border-[#1d4ed8] bg-[#1d4ed8]/[0.05] dark:border-[#60a5fa] dark:bg-[#60a5fa]/[0.08]'
                    : 'border-transparent'
                }`}
              >
                <dt className="text-[#6f6a63] dark:text-[#848078]">Chapters &amp; quiz</dt>
                <dd className="mt-1 font-mono text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                  4/4 · 92% avg
                </dd>
                {/* 4-chapter stepped completion segments */}
                <div className="mt-1.5 flex gap-1 pr-2" aria-hidden="true">
                  {[0, 1, 2, 3].map((segment) => (
                    <span
                      key={segment}
                      className="h-1 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
                    >
                      <span
                        key={activeStage === 0 ? `fill-${segment}` : `steady-${segment}`}
                        className={`block h-full w-full rounded-full bg-[#1d4ed8] dark:bg-[#60a5fa] ${
                          activeStage === 0 ? 'ts-segment-fill' : ''
                        }`}
                        style={{ '--ts-delay': `${segment * 90}ms` } as CSSProperties}
                      />
                    </span>
                  ))}
                </div>
              </div>

              <div
                className={`rounded-lg border-l-2 py-1 pl-2.5 transition-colors duration-200 ${
                  activeStage === 1
                    ? 'border-[#1d4ed8] bg-[#1d4ed8]/[0.05] dark:border-[#60a5fa] dark:bg-[#60a5fa]/[0.08]'
                    : 'border-transparent'
                }`}
              >
                <dt className="text-[#6f6a63] dark:text-[#848078]">Code lab SLA</dt>
                <dd className="mt-1 font-mono text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                  {labVerified ? '1/1 passed · 18h' : 'Awaiting review'}
                </dd>
              </div>
            </dl>

            {/* Stepped Verification Checklist */}
            <div className="space-y-2.5 py-4">
              <div
                className={`flex items-center justify-between gap-2 text-xs transition-colors duration-200 ${
                  labVerified
                    ? 'text-[#1a1917] dark:text-[#eceae4]'
                    : 'text-[#6f6a63] dark:text-[#848078]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <VerificationTick
                    verified={labVerified}
                    animateKey={`git-${labVerified ? '1' : '0'}`}
                  />
                  <span>Public Git repository &amp; smoke tests verified</span>
                </span>
                {labVerified && (
                  <span className="hidden shrink-0 font-mono text-xs text-[#6f6a63] sm:inline dark:text-[#848078]">
                    PR #42
                  </span>
                )}
              </div>

              <div
                className={`flex items-center gap-2 text-xs transition-colors duration-200 ${
                  credentialSigned
                    ? 'text-[#1a1917] dark:text-[#eceae4]'
                    : 'text-[#6f6a63] dark:text-[#848078]'
                }`}
              >
                <VerificationTick
                  verified={credentialSigned}
                  animateKey={`pdf-${credentialSigned ? '1' : '0'}`}
                />
                <span>Downloadable PDF &amp; public portfolio link</span>
              </div>
            </div>

            {/* Quiet synchronized step footer */}
            <div className="flex items-center justify-between gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                Stage {currentStage.index}/03 · {currentStage.shortLabel}
              </span>
              <button
                type="button"
                onClick={() => setUserPaused((prev) => !prev)}
                aria-label={
                  userPaused
                    ? 'Play credential verification sequence'
                    : 'Pause credential verification sequence'
                }
                title={userPaused ? 'Play sequence' : 'Pause sequence'}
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
        </div>
      </div>
    </div>
  );
}
