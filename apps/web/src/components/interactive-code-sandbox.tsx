'use client';

import { Button } from '@tool-school/ui';
import { Play, RotateCcw, Terminal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const DEFAULT_SNIPPET = `// Experiment with RRF hybrid ranking math (runs inside an isolated sandbox)
const k = 60;
const vectorRanks = { chunkA: 1, chunkB: 2, chunkC: 4 };
const lexicalRanks = { chunkB: 1, chunkC: 2, chunkD: 3 };

const ids = new Set([...Object.keys(vectorRanks), ...Object.keys(lexicalRanks)]);
const scored = [...ids].map((id) => {
  const v = vectorRanks[id] ? 1 / (k + vectorRanks[id]) : 0;
  const l = lexicalRanks[id] ? 1 / (k + lexicalRanks[id]) : 0;
  return { id, score: Number((v + l).toFixed(5)) };
}).sort((a, b) => b.score - a.score);

console.log('Hybrid RRF ranking:', scored);`;

function buildSandboxHtml(runId: string, code: string): string {
  const serializedCode = JSON.stringify(code);
  const serializedRunId = JSON.stringify(runId);
  return `<!doctype html><html><body><script>
const runId = ${serializedRunId};
const logs = [];
const fmt = (v) => {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2); } catch { return String(v); }
};
console.log = (...a) => logs.push(a.map(fmt).join(' '));
console.warn = (...a) => logs.push('[warn] ' + a.map(fmt).join(' '));
console.error = (...a) => logs.push('[error] ' + a.map(fmt).join(' '));
try {
  const fn = new Function(${serializedCode});
  const ret = fn();
  if (ret !== undefined) logs.push('=> ' + fmt(ret));
  parent.postMessage({ type: 'ts-sandbox-result', runId, ok: true, logs }, '*');
} catch (err) {
  parent.postMessage({ type: 'ts-sandbox-result', runId, ok: false, logs, error: String(err) }, '*');
}
</script></body></html>`;
}

export function InteractiveCodeSandbox({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(DEFAULT_SNIPPET);
  const [output, setOutput] = useState<string[]>([
    'Click "Run JS" to execute inside an isolated browser sandbox (no cookies or app DOM access).'
  ]);
  const [isError, setIsError] = useState(false);
  const [running, setRunning] = useState(false);
  const [sandboxDoc, setSandboxDoc] = useState<string | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        runId?: string;
        ok?: boolean;
        logs?: string[];
        error?: string;
      } | null;
      if (!data || data.type !== 'ts-sandbox-result') {
        return;
      }
      if (data.runId !== activeRunIdRef.current) {
        return;
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      setRunning(false);
      setSandboxDoc(null);
      if (data.ok) {
        setIsError(false);
        setOutput(
          data.logs && data.logs.length > 0
            ? data.logs
            : ['Execution completed with no console output.']
        );
      } else {
        setIsError(true);
        setOutput([...(data.logs ?? []), data.error ?? 'Runtime error']);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  function runCode() {
    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeRunIdRef.current = runId;
    setRunning(true);
    setIsError(false);
    setOutput(['Running...']);
    setSandboxDoc(buildSandboxHtml(runId, code));

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => {
      if (activeRunIdRef.current === runId) {
        activeRunIdRef.current = null;
        setRunning(false);
        setSandboxDoc(null);
        setIsError(true);
        setOutput(['Execution timed out after 2,000ms (infinite loop guard).']);
      }
    }, 2000);
  }

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Interactive JS Sandbox
          </span>
          <span className="font-mono text-[10px] text-zinc-500">
            Isolated iframe · 2s timeout
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCode(DEFAULT_SNIPPET);
              setIsError(false);
              setOutput(['Reset to default snippet.']);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
          <Button type="button" size="sm" disabled={running} onClick={runCode}>
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running...' : 'Run JS'}
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close code sandbox"
            className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-2">
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          aria-label="Sandbox JavaScript editor"
          className="min-h-48 w-full resize-y border-b border-zinc-200 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 focus:outline-none lg:border-b-0 lg:border-r dark:border-zinc-800"
        />
        <div
          className={`code-scroll min-h-48 max-h-72 overflow-y-auto bg-zinc-900 p-3.5 font-mono text-xs leading-relaxed ${
            isError ? 'text-rose-300' : 'text-emerald-300'
          }`}
        >
          {output.map((line, idx) => (
            <pre key={idx} className="whitespace-pre-wrap break-words">
              {line}
            </pre>
          ))}
        </div>
      </div>

      {sandboxDoc && (
        <iframe
          title="Isolated JS execution sandbox"
          sandbox="allow-scripts"
          srcDoc={sandboxDoc}
          className="hidden"
        />
      )}
    </div>
  );
}
