import { useRef, useState } from 'react';
import { extractErrorMessage } from '../../../lib/apiError';
import { formatPaiseAsInr } from '../../../lib/money';
import * as ordersApi from '../../../api/orders';

type PayMethod = 'cash' | 'upi' | 'wallet';

interface PaymentBoxProps {
  orderId: string;
  /** Paise. */
  balanceDue: number;
  /** Customer's prepaid wallet balance (paise) — enables the "Wallet" option. */
  walletBalance?: number;
  onCollected: () => void;
}

export function PaymentBox({ orderId, balanceDue, walletBalance = 0, onCollected }: PaymentBoxProps) {
  const [amount, setAmount] = useState(String(balanceDue / 100));
  const [method, setMethod] = useState<PayMethod>('cash');
  const [roundOff, setRoundOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Leftover the customer isn't paying (balance minus what's being collected).
  // Only ₹1–9 can be rounded off, so the odd rupees settle instead of lingering.
  const waivePaise = balanceDue - Math.round((Number(amount) || 0) * 100);
  const canRoundOff = waivePaise > 0 && waivePaise <= 900;
  // One-tap suggestion: drop the odd rupees so the balance lands on a round ₹10.
  const suggestWaive = balanceDue % 1000; // paise over the nearest ₹10 below (0–900)
  // One idempotency key per collection intent: reused if the user retries the
  // same amount+method (so a lost-response retry replays instead of double
  // collecting), rotated when they change the inputs or after a success.
  const attemptRef = useRef<{ key: string; sig: string } | null>(null);

  const hasWallet = walletBalance > 0;

  async function handleCollect() {
    setError(null);
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid amount.');
      return;
    }
    setBusy(true);
    const wantRoundOff = roundOff && canRoundOff;
    const sig = `${amt}:${method}:${wantRoundOff}`;
    if (attemptRef.current?.sig !== sig) {
      attemptRef.current = { key: crypto.randomUUID(), sig };
    }
    try {
      await ordersApi.recordPayment(orderId, amt, method, attemptRef.current.key, wantRoundOff);
      attemptRef.current = null; // success -> the next collection is a fresh intent
      onCollected();
    } catch (err) {
      setError(extractErrorMessage(err)); // keep the key so an immediate retry replays
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink/70">Amount (₹)</label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink/70">Method</label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PayMethod)}
            className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            {hasWallet ? <option value="wallet">Wallet ({formatPaiseAsInr(walletBalance)})</option> : null}
          </select>
        </div>
      </div>
      {method === 'wallet' ? (
        <p className="mt-2 text-xs text-ink/60">Deducts from the customer's prepaid wallet ({formatPaiseAsInr(walletBalance)} available).</p>
      ) : null}
      {suggestWaive > 0 && !roundOff ? (
        <button
          type="button"
          onClick={() => {
            setAmount(String((balanceDue - suggestWaive) / 100));
            setRoundOff(true);
          }}
          className="mt-2 rounded-md border border-pine/40 px-2.5 py-1 text-xs font-medium text-pine hover:bg-pine/5"
        >
          Round off — collect {formatPaiseAsInr(balanceDue - suggestWaive)}, waive {formatPaiseAsInr(suggestWaive)}
        </button>
      ) : null}
      {canRoundOff ? (
        <label className="mt-2 flex items-center gap-2 text-sm text-ink/80">
          <input type="checkbox" checked={roundOff} onChange={(e) => setRoundOff(e.target.checked)} className="h-4 w-4 accent-pine" />
          Round off — waive {formatPaiseAsInr(waivePaise)} and mark fully paid
        </label>
      ) : null}
      {error ? <p className="text-error mt-2 text-sm">{error}</p> : null}
      <button type="button" onClick={() => void handleCollect()} disabled={busy} className="btn-primary mt-3 w-full">
        {busy ? 'Saving…' : `Collect ${formatPaiseAsInr(Number(amount) * 100 || 0)}`}
      </button>
    </div>
  );
}
