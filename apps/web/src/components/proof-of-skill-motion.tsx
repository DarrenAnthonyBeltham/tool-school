'use client';

import { Award, BookOpen, Wrench } from 'lucide-react';
import { MotionReveal, SpotlightCard } from './motion-primitives';

function RagVectorGraphic() {
  return (
    <div className="relative h-24 w-full overflow-hidden rounded-xl border border-indigo-200/70 bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/70 p-3 dark:border-indigo-500/20 dark:from-indigo-950/40 dark:via-zinc-950 dark:to-violet-950/30">
      <svg
        viewBox="0 0 240 72"
        className="h-full w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M28 18 C75 18, 92 36, 134 36"
          stroke="currentColor"
          strokeWidth="1.5"
          className="animate-dash-flow text-indigo-400/75"
        />
        <path
          d="M28 54 C75 54, 92 36, 134 36"
          stroke="currentColor"
          strokeWidth="1.5"
          className="animate-dash-flow text-violet-400/75"
        />
        <path
          d="M134 36 L208 36"
          stroke="currentColor"
          strokeWidth="1.8"
          className="animate-dash-flow text-emerald-500/80"
        />
        <circle cx="28" cy="18" r="6" className="fill-indigo-500/20 stroke-indigo-500" strokeWidth="1.5" />
        <circle cx="28" cy="54" r="6" className="fill-violet-500/20 stroke-violet-500" strokeWidth="1.5" />
        <rect
          x="108"
          y="22"
          width="52"
          height="28"
          rx="8"
          className="fill-indigo-600/15 stroke-indigo-500 dark:fill-indigo-500/25"
          strokeWidth="1.5"
        />
        <text
          x="134"
          y="40"
          textAnchor="middle"
          className="fill-indigo-700 font-mono text-[10px] font-semibold dark:fill-indigo-200"
        >
          HNSW
        </text>
        <circle cx="210" cy="36" r="9" className="fill-emerald-500/20 stroke-emerald-500" strokeWidth="1.5" />
        <circle cx="210" cy="36" r="3.5" className="fill-emerald-500" />
      </svg>
    </div>
  );
}

function LabPipelineGraphic() {
  return (
    <div className="relative flex h-24 w-full flex-col justify-center gap-2 overflow-hidden rounded-xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/70 px-3.5 py-2.5 dark:border-emerald-500/20 dark:from-emerald-950/35 dark:via-zinc-950 dark:to-teal-950/25">
      <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
        <span>PR #42 · lab-deliverable</span>
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          48h SLA
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
          <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700 group-hover:w-full" />
        </div>
        <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
          <span>✓ Checklist · ✓ Repo · ✓ Review</span>
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">PASSED</span>
        </div>
      </div>
    </div>
  );
}

function CredentialSealGraphic() {
  return (
    <div className="shimmer-overlay relative flex h-24 w-full items-center justify-between overflow-hidden rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 px-4 dark:border-amber-500/20 dark:from-amber-950/35 dark:via-zinc-950 dark:to-orange-950/20">
      <div className="space-y-1">
        <span className="inline-block rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
          Verified PDF
        </span>
        <p className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
          TS-2026-PROOF
        </p>
        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
          Public Portfolio + LinkedIn
        </p>
      </div>
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
        <span className="animate-pulse-halo absolute inset-0 rounded-full bg-amber-400/35" />
        <span className="relative flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/50 bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25">
          <Award className="h-5 w-5" />
        </span>
      </div>
    </div>
  );
}

const STEPS = [
  {
    step: '01',
    tint: 'indigo' as const,
    icon: BookOpen,
    iconStyle: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300',
    title: 'Read Playbooks & Ask Cited AI',
    description:
      'Study structured Markdown chapters and attached PDFs with an AI Tutor scoped exclusively to your course—every answer cites exact chapters.',
    graphic: <RagVectorGraphic />
  },
  {
    step: '02',
    tint: 'emerald' as const,
    icon: Wrench,
    iconStyle: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
    title: 'Ship Hands-On Deliverable Labs',
    description:
      'Build real repositories against concrete checklists, submit live demos, and receive actionable human code review within the 48-hour Creator SLA.',
    graphic: <LabPipelineGraphic />
  },
  {
    step: '03',
    tint: 'amber' as const,
    icon: Award,
    iconStyle: 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
    title: 'Prove Skill with Verified Credentials',
    description:
      'Unlock downloadable PDF certificates, showcase approved builds in your public engineer portfolio, and share verifiable credential URLs.',
    graphic: <CredentialSealGraphic />
  }
] as const;

export function ProofOfSkillMotionSection() {
  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {STEPS.map((item, idx) => {
        const Icon = item.icon;
        return (
          <MotionReveal key={item.step} delayMs={idx * 110}>
            <SpotlightCard
              tint={item.tint}
              className="group flex h-full flex-col justify-between gap-5 rounded-2xl border border-zinc-200/90 bg-white p-6 shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-indigo-300/70 hover:shadow-lg hover:shadow-indigo-950/5 dark:border-zinc-800/90 dark:bg-zinc-900/80 dark:hover:border-indigo-500/40"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${item.iconStyle}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-zinc-400 dark:text-zinc-600">
                    STEP {item.step}
                  </span>
                </div>

                {item.graphic}

                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {item.description}
                  </p>
                </div>
              </div>
            </SpotlightCard>
          </MotionReveal>
        );
      })}
    </div>
  );
}
