import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../../components/Card';
import { formatPaiseAsInr } from '../../../lib/money';
import { formatIstDateTime } from '../../../lib/datetime';
import { extractErrorMessage } from '../../../lib/apiError';
import * as walletApi from '../../../api/wallet';
import type { WalletTxn } from '../../../api/wallet';

interface WalletCardProps {
  customerId: string;
}

const TXN_LABEL: Record<WalletTxn['type'], string> = {
  topup: 'Top-up',
  debit: 'Order payment',
  refund: 'Refund',
  adjust: 'Adjustment',
};

export function WalletCard({ customerId }: WalletCardProps) {
  const [state, setState] = useState<walletApi.WalletState | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState(await walletApi.getWallet(customerId));
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function topUp() {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid amount.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await walletApi.topUpWallet(customerId, amt, method);
      setAmount('');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-medium text-ink">Prepaid wallet</h2>
        <span className="font-display text-xl font-medium text-pine">
          {state ? formatPaiseAsInr(state.balance) : '—'}
        </span>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink/70">Add money (₹)</label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-28 rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
        </div>
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as 'cash' | 'upi')}
          className="rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
        </select>
        <button type="button" onClick={() => void topUp()} disabled={busy} className="btn-cta">
          {busy ? 'Adding…' : 'Top up'}
        </button>
      </div>
      {error ? <p className="text-error mb-3 text-sm">{error}</p> : null}

      {state && state.transactions.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-ink/15 text-ink/60">
                <th className="py-1.5 font-medium">When</th>
                <th className="py-1.5 font-medium">Type</th>
                <th className="py-1.5 text-right font-medium">Amount</th>
                <th className="py-1.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {state.transactions.map((t) => {
                const credit = t.type === 'topup' || t.type === 'refund';
                return (
                  <tr key={t._id} className="border-b border-ink/5">
                    <td className="py-1.5 text-ink/70">{formatIstDateTime(t.createdAt)}</td>
                    <td className="py-1.5 text-ink">
                      {TXN_LABEL[t.type]}
                      {t.method ? <span className="text-ink/50"> · {t.method}</span> : null}
                    </td>
                    <td className={'py-1.5 text-right ' + (credit ? 'text-pine' : 'text-ink/80')}>
                      {credit ? '+' : '−'} {formatPaiseAsInr(t.amount)}
                    </td>
                    <td className="py-1.5 text-right text-ink/80">{formatPaiseAsInr(t.balanceAfter)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-ink/50">No wallet activity yet.</p>
      )}
    </Card>
  );
}
