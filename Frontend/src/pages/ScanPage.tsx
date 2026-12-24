import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { Card } from '../components/Card';
import { useAuth } from '../hooks/useAuth';
import { extractErrorMessage } from '../lib/apiError';
import * as ordersApi from '../api/orders';
import type { ScanOp, ScanResult } from '../api/orders';

type FeedbackKind = 'success' | 'complete' | 'warn' | 'error';
interface Feedback {
  kind: FeedbackKind;
  message: string;
}

interface OpenChallan {
  challanNo: string;
  customerName: string;
  storeName: string;
  expected: number;
  scanned: number;
  remaining: number;
}

const OP_LABEL: Record<ScanOp, string> = {
  auto: 'Auto (detect)',
  receive: 'Receive at HQ',
  dispatch: 'Dispatch to Store',
};

/** Short beep — high for a good scan, mid for a skipped duplicate, low for an error. Best-effort. */
function beep(kind: 'ok' | 'skip' | 'err') {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = kind === 'ok' ? 880 : kind === 'skip' ? 600 : 220;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.07, ctx.currentTime);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'err' ? 0.22 : 0.08));
    osc.onended = () => void ctx.close();
  } catch {
    /* audio not available — ignore */
  }
}

const FEEDBACK_STYLE: Record<FeedbackKind, string> = {
  success: 'bg-pine/10 text-pine ring-pine/20',
  complete: 'bg-pine text-cream ring-pine',
  warn: 'bg-amber-100 text-amber-800 ring-amber-300',
  error: 'bg-rust/10 text-rust ring-rust/30',
};

export default function ScanPage() {
  const { user } = useAuth();
  const [op, setOp] = useState<ScanOp>('auto');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<ScanResult | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [open, setOpen] = useState<Record<string, OpenChallan>>({});
  const [log, setLog] = useState<Array<{ t: number; kind: FeedbackKind; text: string }>>([]);
  const [cameraActive, setCameraActive] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const cameraActiveRef = useRef(cameraActive);
  cameraActiveRef.current = cameraActive;

  const focus = useCallback(() => {
    if (!cameraActiveRef.current) {
      inputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    focus();
  }, [focus, op]);

  function switchOp(next: ScanOp) {
    if (next === op) return;
    setOp(next);
    setActive(null);
    setFeedback(null);
    setOpen({});
    setLog([]);
    setValue('');
    if (!cameraActiveRef.current) {
      setTimeout(focus, 0);
    }
  }

  const submit = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code || busyRef.current) return; // lock out duplicate submits while a scan is in flight
      busyRef.current = true;
      setBusy(true);
      const prevOpen = activeRef.current && !activeRef.current.complete ? activeRef.current.challanNo : null;
      try {
        const r = await ordersApi.scanGarment(op, code);
        setOpen((o) => {
          const next = { ...o };
          if (r.complete) delete next[r.challanNo];
          else
            next[r.challanNo] = {
              challanNo: r.challanNo,
              customerName: r.customerName,
              storeName: r.storeName,
              expected: r.expected,
              scanned: r.scanned,
              remaining: r.remaining,
            };
          return next;
        });
        setActive(r);
        const switched = prevOpen && prevOpen !== r.challanNo;
        let kind: FeedbackKind;
        let message: string;
        if (r.duplicate) {
          kind = 'warn';
          message = `⤼ Already ${r.op === 'receive' ? 'received' : 'dispatched'} — skipped. ${r.challanNo} is ${r.scanned}/${r.expected}.`;
        } else if (r.complete) {
          kind = 'complete';
          message = `✓ ${r.challanNo} complete — all ${r.expected} pieces ${r.op === 'receive' ? 'received at HQ' : 'dispatched to store'}.`;
        } else if (switched) {
          kind = 'warn';
          message = `Scanned ${r.challanNo} (${r.scanned}/${r.expected}). Heads up: ${prevOpen} is still open — finish or set it aside.`;
        } else {
          kind = 'success';
          message = `✓ ${r.challanNo} — ${r.scanned}/${r.expected} pieces.`;
        }
        setFeedback({ kind, message });
        beep(r.duplicate ? 'skip' : 'ok');
        setLog((l) =>
          [
            {
              t: Date.now(),
              kind: r.duplicate ? ('warn' as const) : r.complete ? ('complete' as const) : ('success' as const),
              text: r.duplicate
                ? `${r.challanNo} · ${r.garmentLabel} #${r.garmentSeq} · already ${r.op === 'receive' ? 'received' : 'dispatched'} (skipped)`
                : `${r.challanNo} · ${r.garmentLabel} #${r.garmentSeq} → ${r.scanned}/${r.expected}`,
            },
            ...l,
          ].slice(0, 12),
        );
      } catch (e) {
        const msg = extractErrorMessage(e);
        setFeedback({ kind: 'error', message: msg });
        beep('err');
        setLog((l) => [{ t: Date.now(), kind: 'error' as const, text: `${code} · ${msg}` }, ...l].slice(0, 12));
      } finally {
        busyRef.current = false;
        setBusy(false);
        setValue('');
        if (!cameraActiveRef.current) {
          setTimeout(focus, 0);
        }
      }
    },
    [op, focus],
  );

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // Scanners end a scan with Enter or Tab — handle both, keep focus in the box.
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      void submit(value);
    }
  }

  // Scanning is an HQ operation — keep non-HQ users out of the page entirely.
  if (user && user.atHq === false) {
    return <Navigate to="/" replace />;
  }

  const openList = Object.values(open);

  return (
    <div>
      <h1 className="mb-1 text-2xl">Scan</h1>
      <p className="mb-5 text-sm text-ink/60">Scan garments to receive a bag at HQ or dispatch it back to the store. Counts update as you scan.</p>

      <div className="mb-5 inline-flex rounded-lg bg-ink/5 p-1">
        {(['auto', 'receive', 'dispatch'] as ScanOp[]).map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => switchOp(o)}
            className={
              'rounded-md px-4 py-2 text-sm font-medium transition-colors ' +
              (op === o ? 'bg-pine text-cream' : 'text-ink/70 hover:bg-ink/10')
            }
          >
            {OP_LABEL[o]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-medium text-ink">
                Scan garment ({OP_LABEL[op]})
              </label>
              <button
                type="button"
                onClick={() => setCameraActive((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                  cameraActive
                    ? 'bg-rust text-cream hover:bg-rust/90'
                    : 'bg-pine text-cream hover:bg-pine/90'
                }`}
              >
                {cameraActive ? '⏹ Close Camera' : '📷 Use Camera / Phone'}
              </button>
            </div>

            {/* Live Camera Viewfinder */}
            {cameraActive ? (
              <QrCameraScanner onScan={(decodedText) => void submit(decodedText)} />
            ) : null}

            {/* Hardware Scanner / Manual Input */}
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => {
                if (!cameraActive) setTimeout(focus, 80);
              }}
              autoFocus={!cameraActive}
              autoComplete="off"
              spellCheck={false}
              placeholder={cameraActive ? 'Camera scanning active (or type here)…' : 'Waiting for scan…'}
              className="w-full rounded-md border-2 border-pine/40 bg-cream px-4 py-3 font-mono text-lg text-ink focus:border-pine focus:outline-none focus:ring-2 focus:ring-pine/30"
            />
            <p className="mt-1 text-xs text-ink/50">
              {op === 'auto' ? 'Auto picks Receive or Dispatch from each order’s status. ' : ''}
              {cameraActive
                ? 'Camera will automatically beep and record when a QR code is detected.'
                : 'Keep this page open; box stays focused for your USB scanner.'}{' '}
              {busy ? 'Recording…' : ''}
            </p>
          </Card>

          {feedback ? (
            <div className={'rounded-lg px-4 py-3 text-sm font-medium ring-1 ' + FEEDBACK_STYLE[feedback.kind]}>
              {feedback.message}
            </div>
          ) : null}

          {active ? (
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-display text-xl font-medium text-ink">{active.challanNo}</p>
                  <p className="text-sm text-ink/60">
                    {active.customerName} · {active.storeName} · {active.orderRef}
                  </p>
                </div>
                {active.complete ? (
                  <span className="rounded-full bg-pine px-3 py-1 text-xs font-semibold text-cream">Complete</span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">In progress</span>
                )}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <Count label="Expected" value={active.expected} tone="ink" />
                <Count label="Scanned" value={active.scanned} tone="pine" />
                <Count label="Remaining" value={active.remaining} tone={active.remaining > 0 ? 'rust' : 'pine'} />
              </div>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          {openList.length > 0 ? (
            <Card>
              <p className="mb-2 text-sm font-medium text-ink">Open challans ({openList.length})</p>
              <ul className="space-y-1.5">
                {openList.map((c) => (
                  <li key={c.challanNo} className="flex items-center justify-between text-sm">
                    <span className="text-ink">{c.challanNo}</span>
                    <span className="text-ink/60">
                      {c.scanned}/{c.expected} · <span className="font-medium text-rust">{c.remaining} left</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <p className="mb-2 text-sm font-medium text-ink">Recent scans</p>
            {log.length === 0 ? (
              <p className="text-sm text-ink/50">No scans yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {log.map((e) => (
                  <li key={e.t} className="flex items-start gap-2 text-xs">
                    <span
                      className={
                        'mt-0.5 h-2 w-2 shrink-0 rounded-full ' +
                        (e.kind === 'error' ? 'bg-rust' : e.kind === 'complete' ? 'bg-pine' : e.kind === 'warn' ? 'bg-amber-400' : 'bg-pine/60')
                      }
                    />
                    <span className="text-ink/70">{e.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone: 'ink' | 'pine' | 'rust' }) {
  const color = tone === 'pine' ? 'text-pine' : tone === 'rust' ? 'text-rust' : 'text-ink';
  return (
    <div className="rounded-lg bg-ink/5 py-3">
      <p className="text-xs text-ink/60">{label}</p>
      <p className={'mt-0.5 font-display text-3xl font-semibold ' + color}>{value}</p>
    </div>
  );
}

function QrCameraScanner({ onScan }: { onScan: (code: string) => Promise<void> | void }) {
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isStarting, setIsStarting] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const isProcessingRef = useRef(false);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  // 1. Detect all available cameras on device once on mount
  useEffect(() => {
    let active = true;
    Html5Qrcode.getCameras()
      .then((devices) => {
        if (!active) return;
        if (devices && devices.length > 0) {
          setCameras(devices);
          const back = devices.find((d) => /back|rear|environment/i.test(d.label));
          setSelectedCameraId(back ? back.id : devices[0].id);
        } else {
          setSelectedCameraId('DEFAULT_ENVIRONMENT');
        }
      })
      .catch(() => {
        if (!active) return;
        setSelectedCameraId('DEFAULT_ENVIRONMENT');
      });

    return () => {
      active = false;
    };
  }, []);

  // 2. Initialize and start Html5Qrcode on the mounted DOM element
  useEffect(() => {
    if (!selectedCameraId) return;

    let active = true;
    setIsStarting(true);
    setError(null);

    const scanner = new Html5Qrcode('qr-camera-reader');
    scannerRef.current = scanner;

    const cameraConfig =
      selectedCameraId === 'DEFAULT_ENVIRONMENT'
        ? { facingMode: 'environment' }
        : selectedCameraId;

    const scanConfig = {
      fps: 10,
      qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
        const edge = Math.min(viewfinderWidth, viewfinderHeight);
        const size = Math.max(160, Math.floor(edge * 0.72));
        return { width: size, height: size };
      },
      aspectRatio: 1.0,
    };

    const handleSuccess = async (decodedText: string) => {
      const code = decodedText.trim();
      if (!code || isProcessingRef.current) return;

      const now = Date.now();
      // Block the exact same garment code within 4 seconds
      if (lastScanRef.current.code === code && now - lastScanRef.current.time < 4000) {
        return;
      }

      // Lock scanning immediately
      isProcessingRef.current = true;
      lastScanRef.current = { code, time: now };
      setIsPaused(true);

      // Pause QR decoding while request is in flight
      try {
        if (scannerRef.current && scannerRef.current.getState() === Html5QrcodeScannerState.SCANNING) {
          scannerRef.current.pause(true);
        }
      } catch {}

      try {
        await onScanRef.current(code);
      } finally {
        // Cooldown window (1.8s) so operator can move garment away
        setTimeout(() => {
          try {
            if (scannerRef.current && scannerRef.current.getState() === Html5QrcodeScannerState.PAUSED) {
              scannerRef.current.resume();
            }
          } catch {}
          setIsPaused(false);
          isProcessingRef.current = false;
        }, 1800);
      }
    };

    const startScanner = async () => {
      try {
        await scanner.start(cameraConfig, scanConfig, handleSuccess, () => {});
        if (active) {
          setIsStarting(false);
        }
      } catch (err) {
        if (selectedCameraId === 'DEFAULT_ENVIRONMENT') {
          try {
            await scanner.start({ facingMode: 'user' }, scanConfig, handleSuccess, () => {});
            if (active) {
              setIsStarting(false);
            }
            return;
          } catch {
            // fall through
          }
        }

        if (active) {
          setIsStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to start camera. Please verify camera permissions in your browser.';
          setError(msg);
        }
      }
    };

    void startScanner();

    return () => {
      active = false;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        try {
          const state = s.getState();
          if (state === Html5QrcodeScannerState.SCANNING || state === Html5QrcodeScannerState.PAUSED) {
            void s
              .stop()
              .then(() => {
                try {
                  s.clear();
                } catch {}
              })
              .catch(() => {
                try {
                  s.clear();
                } catch {}
              });
          } else {
            s.clear();
          }
        } catch {}
      }
    };
  }, [selectedCameraId]);

  return (
    <div className="mb-4 space-y-2">
      {cameras.length > 1 && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-ink/5 px-2.5 py-1.5 text-xs">
          <span className="font-medium text-ink/70">Select Camera:</span>
          <select
            value={selectedCameraId}
            onChange={(e) => setSelectedCameraId(e.target.value)}
            className="rounded border border-pine/30 bg-cream px-2 py-1 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-pine"
          >
            {cameras.map((c, i) => (
              <option key={c.id} value={c.id}>
                {c.label || `Camera ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Viewfinder element */}
      <div className="relative mx-auto aspect-square max-w-[280px] overflow-hidden rounded-xl border-2 border-pine/40 bg-ink/5 shadow-inner sm:max-w-[320px]">
        <div id="qr-camera-reader" className="h-full w-full" />
        {isStarting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-cream/90 p-4 text-center">
            <span className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-pine border-t-transparent" />
            <p className="text-xs font-medium text-ink/70">Connecting to camera…</p>
          </div>
        )}
        {isPaused && !isStarting && (
          <div className="absolute top-2 right-2 rounded bg-pine/90 px-2 py-0.5 text-[11px] font-semibold text-cream shadow">
            Recorded ✓
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-rust/10 p-2.5 text-center text-xs text-rust ring-1 ring-rust/30">
          ⚠️ {error}
        </div>
      )}

      <p className="text-center text-xs font-medium text-pine">
        {isPaused ? '✓ Garment scanned — ready for next in 1 sec…' : '● Live Camera Active — Hold QR code in front of camera'}
      </p>
      <p className="text-center text-[11px] text-ink/50">
        💡 If the screen is black on your laptop, please ensure your laptop webcam's physical privacy slider or F9 key is open.
      </p>
    </div>
  );
}
