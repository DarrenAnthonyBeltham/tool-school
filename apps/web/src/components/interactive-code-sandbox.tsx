'use client';

import { Button } from '@tool-school/ui';
import { Play, RotateCcw, Terminal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_SNIPPET = `// Experiment with RRF hybrid ranking math (runs in an opaque-origin sandbox)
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

const EXECUTION_TIMEOUT_MS = 2_000;
const MAX_LOG_LINES = 200;
const MAX_LINE_CHARS = 2_000;

function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildWorkerSource(code: string): string {
  return `'use strict';
const __MAX_LINES = ${MAX_LOG_LINES};
const __MAX_CHARS = ${MAX_LINE_CHARS};
const __logs = [];
let __truncated = false;
const __fmt = (v) => {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2); } catch { return String(v); }
};
const __pushLog = (prefix, args) => {
  if (__logs.length >= __MAX_LINES) {
    __truncated = true;
    return;
  }
  const raw = prefix + args.map(__fmt).join(' ');
  __logs.push(raw.length > __MAX_CHARS ? raw.slice(0, __MAX_CHARS) + '… [truncated]' : raw);
};
const console = Object.freeze({
  log: (...a) => __pushLog('', a),
  info: (...a) => __pushLog('', a),
  warn: (...a) => __pushLog('[warn] ', a),
  error: (...a) => __pushLog('[error] ', a)
});
const __post = self.postMessage.bind(self);
(async () => {
${code}
})()
  .then(async (ret) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (ret !== undefined) {
      __pushLog('=> ', [ret]);
    }
    if (__truncated) {
      __logs.push('[output truncated after ' + __MAX_LINES + ' lines]');
    }
    __post({ ok: true, logs: __logs });
  })
  .catch((err) => {
    __post({
      ok: false,
      logs: __logs,
      error: err && err.stack ? String(err.stack) : String(err)
    });
  });
`;
}

function buildSandboxIframeHtml(runId: string, code: string): string {
  const serializedRunId = serializeForInlineScript(runId);
  const serializedWorkerSrc = serializeForInlineScript(buildWorkerSource(code));
  const timeoutMs = EXECUTION_TIMEOUT_MS;

  // Hosted inside <iframe sandbox="allow-scripts"> (NO allow-same-origin -> opaque null origin):
  // - Zero cookies, zero same-origin API access, zero DOM/storage access
  // - Strict meta CSP blocks all network egress (connect-src 'none', default-src 'none')
  // - Dedicated Blob Worker runs user code asynchronously without eval/new Function
  //   and can be forcefully terminated if the snippet enters an infinite loop.
  return `<!doctype html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none';">
</head>
<body>
<script>
(function () {
  const runId = ${serializedRunId};
  const workerSource = ${serializedWorkerSrc};
  let finished = false;
  let worker = null;
  let blobUrl = null;
  let timer = null;

  function finish(payload) {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    if (worker) {
      try { worker.terminate(); } catch {}
    }
    if (blobUrl) {
      try { URL.revokeObjectURL(blobUrl); } catch {}
    }
    parent.postMessage(Object.assign({ type: 'ts-sandbox-result', runId }, payload), '*');
  }

  try {
    const blob = new Blob([workerSource], { type: 'text/javascript' });
    blobUrl = URL.createObjectURL(blob);
    worker = new Worker(blobUrl);
    worker.onmessage = function (ev) {
      const data = ev && ev.data ? ev.data : {};
      finish({ ok: Boolean(data.ok), logs: Array.isArray(data.logs) ? data.logs : [], error: data.error });
    };
    worker.onerror = function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      finish({ ok: false, logs: [], error: (ev && ev.message) ? String(ev.message) : 'Syntax or runtime error in snippet.' });
    };
    timer = setTimeout(function () {
      finish({ ok: false, logs: [], error: 'Execution timed out after 2,000ms (infinite loop terminated).' });
    }, ${timeoutMs});
  } catch (err) {
    finish({ ok: false, logs: [], error: 'Unable to start isolated worker: ' + String(err) });
  }
})();
</script>
</body>
</html>`;
}

export function InteractiveCodeSandbox({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(DEFAULT_SNIPPET);
  const [output, setOutput] = useState<string[]>([
    'Click "Run JS" to execute inside an opaque-origin sandboxed worker (supports async/await; no cookies, DOM, or network access).'
  ]);
  const [isError, setIsError] = useState(false);
  const [running, setRunning] = useState(false);
  const [sandboxRun, setSandboxRun] = useState<{ runId: string; srcDoc: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopSandbox = useCallback(() => {
    activeRunIdRef.current = null;
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setSandboxRun(null);
    setRunning(false);
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'null') {
        return;
      }
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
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
      if (!activeRunIdRef.current || data.runId !== activeRunIdRef.current) {
        return;
      }

      stopSandbox();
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
  }, [stopSandbox]);

  function runCode() {
    stopSandbox();
    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeRunIdRef.current = runId;
    setRunning(true);
    setIsError(false);
    setOutput(['Running...']);
    setSandboxRun({
      runId,
      srcDoc: buildSandboxIframeHtml(runId, code)
    });

    timeoutRef.current = setTimeout(() => {
      if (activeRunIdRef.current === runId) {
        stopSandbox();
        setIsError(true);
        setOutput(['Execution timed out after 2,000ms (infinite loop terminated).']);
      }
    }, EXECUTION_TIMEOUT_MS + 350);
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
            Opaque-origin Worker · async/await · 2s timeout
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              stopSandbox();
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
            onClick={() => {
              stopSandbox();
              onClose();
            }}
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
          className={`scrollbar-dark min-h-48 max-h-72 overflow-y-auto bg-zinc-900 p-3.5 font-mono text-xs leading-relaxed ${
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

      {sandboxRun && (
        <iframe
          key={sandboxRun.runId}
          ref={iframeRef}
          title="Opaque-origin JS execution sandbox"
          sandbox="allow-scripts"
          srcDoc={sandboxRun.srcDoc}
          className="hidden"
        />
      )}
    </div>
  );
}
