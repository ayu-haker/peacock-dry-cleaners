import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Wake screen for apps whose API sleeps on free hosting (Render, Railway, Koyeb...).
 * Polls `healthUrl` on load. If it has not answered within `slowAfterMs`, shows a
 * "server is starting" card with noughts and crosses, and renders `children` only once
 * the API is up, so no request fires against a sleeping server.
 */
type Props = {
  healthUrl: string;
  children: ReactNode;
  slowAfterMs?: number; // show the wake screen after this long (default 2s)
  expectedWakeSeconds?: number; // drives the progress bar (default 60)
};

const RETRY_EVERY_MS = 3000;
const RECHECK_AFTER_MS = 14 * 60 * 1000; // free Render sleeps after 15 idle minutes

const isUp = async (url: string): Promise<boolean> => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
};

export default function ServerWakeGate({ healthUrl, children, slowAfterMs = 2000, expectedWakeSeconds = 60 }: Props) {
  const [phase, setPhase] = useState<'checking' | 'waking' | 'ready' | 'idle'>('checking');
  const [booted, setBooted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const running = useRef(false);
  const lastOk = useRef(0);

  const poll = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    const started = Date.now();
    const slow = setTimeout(() => setPhase('waking'), slowAfterMs);
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    let wasSlow = false;
    while (!(await isUp(healthUrl))) {
      wasSlow = true;
      await new Promise((r) => setTimeout(r, RETRY_EVERY_MS));
    }
    if (Date.now() - started > slowAfterMs) wasSlow = true;
    clearTimeout(slow);
    clearInterval(tick);
    lastOk.current = Date.now();
    running.current = false;
    setBooted(true);
    setPhase(wasSlow ? 'ready' : 'idle');
  }, [healthUrl, slowAfterMs]);

  useEffect(() => {
    const start = setTimeout(poll, 0);
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || running.current) return;
      if (Date.now() - lastOk.current <= RECHECK_AFTER_MS) return;
      setElapsed(0);
      poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(start);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll]);

  const progress = Math.min(95, Math.round((elapsed / expectedWakeSeconds) * 100));

  return (
    <>
      {booted && children}
      {(phase === 'waking' || phase === 'ready') && (
        <div className="fixed inset-0 z-[100] flex overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Server status">
          <div className="m-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            {phase === 'waking' ? (
              <>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  Starting the server
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  This demo runs on a free server that sleeps when idle. Waking it takes about
                  <strong> 1–2 minutes</strong>. The page continues automatically.
                </p>
                <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-indigo-500 transition-all duration-1000" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{elapsed}s elapsed</p>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <h2 className="text-base font-bold text-slate-900">Server is ready</h2>
                  <p className="mt-1 text-xs text-slate-600">Thanks for waiting.</p>
                </div>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setPhase('idle')}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Continue
                </button>
              </div>
            )}
            <div className="mt-5 border-t pt-4">
              <p className="mb-3 text-center text-xs font-semibold text-slate-500">Play while you wait</p>
              <TicTacToe />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

type Cell = 'X' | 'O' | null;
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

const winnerOf = (b: Cell[]) => {
  for (const line of LINES) {
    const [a, c, d] = line;
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return { mark: b[a], line };
  }
  return null;
};

// Win if possible, usually block, else centre, corner, anything. Beatable on purpose.
const computerMove = (b: Cell[]): number => {
  const empty = b.flatMap((v, i) => (v ? [] : [i]));
  const completes = (mark: Cell) => empty.find((i) => winnerOf(b.map((v, j) => (j === i ? mark : v)))?.mark === mark);
  const win = completes('O');
  if (win !== undefined) return win;
  const block = completes('X');
  if (block !== undefined && Math.random() < 0.85) return block;
  if (b[4] === null) return 4;
  const corners = [0, 2, 6, 8].filter((i) => b[i] === null);
  const pool = corners.length ? corners : empty;
  return pool[Math.floor(Math.random() * pool.length)];
};

function TicTacToe() {
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [score, setScore] = useState({ you: 0, cpu: 0, draw: 0 });
  const result = winnerOf(board);
  const full = board.every(Boolean);
  const over = Boolean(result) || full;
  const xTurn = board.filter(Boolean).length % 2 === 0;

  useEffect(() => {
    if (over || xTurn) return;
    const t = setTimeout(() => setBoard((b) => {
      const move = computerMove(b); // pick once, then place
      return b.map((v, i) => (i === move ? 'O' : v));
    }), 350);
    return () => clearTimeout(t);
  }, [board, over, xTurn]);

  // Count each finished game once
  const recorded = useRef(false);
  useEffect(() => {
    if (!over) { recorded.current = false; return; }
    if (recorded.current) return;
    recorded.current = true;
    const t = setTimeout(() =>
      setScore((s) => (result?.mark === 'X' ? { ...s, you: s.you + 1 } : result?.mark === 'O' ? { ...s, cpu: s.cpu + 1 } : { ...s, draw: s.draw + 1 })), 0);
    return () => clearTimeout(t);
    // `result` is a new object every render; depending on it would cancel the count.
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (i: number) => {
    if (over || !xTurn || board[i]) return;
    setBoard((b) => b.map((v, j) => (j === i ? 'X' : v)));
  };

  const status = result?.mark === 'X' ? 'You win!' : result?.mark === 'O' ? 'Computer wins' : full ? 'Draw' : xTurn ? 'Your turn (X)' : 'Computer is thinking…';

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-4 text-xs font-semibold text-slate-600">
        <span>You <span className="text-indigo-600">{score.you}</span></span>
        <span>Draw {score.draw}</span>
        <span>Computer <span className="text-rose-600">{score.cpu}</span></span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200 p-1.5">
        {board.map((cell, i) => (
          <button
            key={i}
            type="button"
            onClick={() => play(i)}
            aria-label={`Cell ${i + 1}${cell ? `, ${cell}` : ''}`}
            className={[
              'h-16 w-16 rounded-lg text-3xl font-black transition-colors',
              result?.line.includes(i) ? 'bg-amber-100' : 'bg-white',
              !cell && !over && xTurn ? 'cursor-pointer hover:bg-indigo-50' : '',
              cell === 'X' ? 'text-indigo-600' : cell === 'O' ? 'text-rose-500' : '',
            ].join(' ')}
          >
            {cell}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium text-slate-700">{status}</span>
        {board.some(Boolean) && (
          <button type="button" onClick={() => setBoard(Array(9).fill(null))} className="text-xs font-semibold text-indigo-600 hover:underline">
            New game
          </button>
        )}
      </div>
    </div>
  );
}
