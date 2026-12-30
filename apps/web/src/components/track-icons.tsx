import type { CategoryVisualTheme } from '@/lib/course-visuals';

type TrackIconKey = CategoryVisualTheme['iconKey'];

export function TrackSchematicMark({ iconKey }: { iconKey: TrackIconKey }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-[#f2efe9] text-[#57534e] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:border-[#1d4ed8]/30 group-hover:bg-[#fdfcf9] dark:border-white/10 dark:bg-[#151618] dark:text-[#a4a096] dark:group-hover:border-[#60a5fa]/35 dark:group-hover:bg-[#24262b]"
    >
      {iconKey === 'ai' && <AiVectorSchematic />}
      {iconKey === 'systems' && <SystemsStackSchematic />}
      {iconKey === 'tools' && <DevToolsCliSchematic />}
      {iconKey === 'interview' && <ArchitectureTreeSchematic />}
    </span>
  );
}

/** Applied AI Engineering: 2D vector space + cosine nearest-neighbor ray */
function AiVectorSchematic() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Coordinate frame */}
      <path d="M4 4v15.5a.5.5 0 0 0 .5.5H20" className="opacity-45" />
      {/* Secondary neighbor chunks */}
      <circle cx="9" cy="8.5" r="1.4" className="opacity-65" />
      <circle cx="17.5" cy="15.5" r="1.4" className="opacity-65" />
      {/* Query origin node */}
      <circle cx="7.5" cy="15.5" r="1.5" />
      {/* Cosine retrieval ray to nearest neighbor */}
      <path
        d="M8.8 14.3L15.1 8.8"
        strokeDasharray="10"
        className="stroke-[#1d4ed8] transition-[stroke-dashoffset,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] [stroke-dashoffset:3] group-hover:[stroke-dashoffset:0] dark:stroke-[#60a5fa]"
      />
      {/* Matched nearest-neighbor node + focus ring */}
      <circle
        cx="16.5"
        cy="7.5"
        r="1.75"
        className="fill-[#1d4ed8]/15 stroke-[#1d4ed8] dark:fill-[#60a5fa]/20 dark:stroke-[#60a5fa]"
      />
      <circle
        cx="16.5"
        cy="7.5"
        r="3.4"
        className="origin-[16.5px_7.5px] scale-75 stroke-[#1d4ed8] opacity-0 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100 group-hover:opacity-45 dark:stroke-[#60a5fa]"
      />
    </svg>
  );
}

/** Modern Software Engineering: API service routed to Postgres database stack */
function SystemsStackSchematic() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* API service box */}
      <rect x="3" y="8.5" width="5.5" height="7" rx="1.25" />
      <path d="M5 11h1.5M5 13h1.5" className="opacity-65" />
      {/* Connection wire */}
      <path d="M8.5 12h5.5" className="opacity-55" />
      {/* Request packet sliding along the wire on hover */}
      <circle
        cx="10.2"
        cy="12"
        r="1.35"
        className="fill-[#1d4ed8] stroke-none transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[2.4px] dark:fill-[#60a5fa]"
      />
      {/* Postgres database cylinder */}
      <ellipse
        cx="17.5"
        cy="8"
        rx="3.5"
        ry="1.6"
        className="transition-colors duration-200 group-hover:stroke-[#1d4ed8] dark:group-hover:stroke-[#60a5fa]"
      />
      <path d="M14 8v8c0 .9 1.6 1.6 3.5 1.6s3.5-.7 3.5-1.6V8" />
      <path d="M14 12c0 .9 1.6 1.6 3.5 1.6s3.5-.7 3.5-1.6" className="opacity-65" />
    </svg>
  );
}

/** Developer Tools: Terminal prompt + 2-stage CI pipeline rail */
function DevToolsCliSchematic() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Terminal frame */}
      <rect x="3" y="4" width="18" height="11.5" rx="2" />
      {/* Prompt chevron */}
      <path d="M6.5 8l2.2 1.8L6.5 11.6" />
      {/* Command caret extending slightly on hover */}
      <path
        d="M11 11.6h4"
        className="origin-[11px_11.6px] stroke-[#1d4ed8] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-125 dark:stroke-[#60a5fa]"
      />
      {/* CI pipeline rail underneath */}
      <path d="M6.5 19.5h11" className="opacity-50" />
      <circle cx="6.5" cy="19.5" r="1.4" className="fill-[#f2efe9] dark:fill-[#151618]" />
      <circle
        cx="17.5"
        cy="19.5"
        r="1.6"
        className="fill-[#1d4ed8]/15 stroke-[#1d4ed8] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 dark:fill-[#60a5fa]/20 dark:stroke-[#60a5fa]"
      />
    </svg>
  );
}

/** Technical Interview Prep: Load-balanced architecture tree & routing trade-off */
function ArchitectureTreeSchematic() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Root ingress / load balancer */}
      <rect x="9.5" y="3.5" width="5" height="4" rx="1" />
      {/* Balanced distribution bus */}
      <path d="M12 7.5V12M5.5 12h13M5.5 12v4M12 12v4" className="opacity-50" />
      {/* Highlighted optimal routing branch */}
      <path
        d="M12 7.5V12h6.5v4"
        strokeDasharray="16"
        className="stroke-[#1d4ed8] transition-[stroke-dashoffset] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] [stroke-dashoffset:4] group-hover:[stroke-dashoffset:0] dark:stroke-[#60a5fa]"
      />
      {/* Downstream service nodes */}
      <rect x="3.5" y="16" width="4" height="4" rx="0.9" className="opacity-70" />
      <rect x="10" y="16" width="4" height="4" rx="0.9" className="opacity-70" />
      <rect
        x="16.5"
        y="16"
        width="4"
        height="4"
        rx="0.9"
        className="fill-[#1d4ed8]/15 stroke-[#1d4ed8] dark:fill-[#60a5fa]/20 dark:stroke-[#60a5fa]"
      />
    </svg>
  );
}
