import { useEffect, useState } from 'react';
import { extractErrorMessage } from '../../../lib/apiError';
import { ROLE_LABELS } from '../../../lib/constants';
import * as usersApi from '../../../api/users';
import type { StoreUser } from '../../../api/users';

interface ResetPasswordPanelProps {
  storeId: string;
}

function generatePassword(): string {
  // Browser CSPRNG, base36, 12 chars — long enough to be safe as a temporary
  // credential the owner will change, short enough to read over the phone.
  const bytes = new Uint32Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => n.toString(36))
    .join('')
    .slice(0, 12);
}

/**
 * HQ's rescue path for a store user who is locked out. Shows the new
 * password once so it can be passed on — it's hashed server-side and can
 * never be read back.
 */
export function ResetPasswordPanel({ storeId }: ResetPasswordPanelProps) {
  const [users, setUsers] = useState<StoreUser[]>([]);
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; password: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void usersApi
      .listStoreUsers(storeId)
      .then((list) => {
        if (cancelled) return;
        setUsers(list);
        if (list[0]) setUserId(list[0].id);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [storeId]);

  async function handleReset() {
    setError(null);
    if (!userId) {
      setError('Pick a user first.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    const user = users.find((u) => u.id === userId);
    if (!window.confirm(`Reset the password for ${user?.email ?? 'this user'}? Their current password stops working immediately.`)) {
      return;
    }

    setBusy(true);
    try {
      const updated = await usersApi.resetUserPassword(userId, password);
      setDone({ email: updated.email, password });
      setPassword('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (users.length === 0) {
    return <p className="text-sm text-ink/50">No staff accounts at this store.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink/60">
        Use this when a store user forgets their password. They can sign in with the new one straight away.
      </p>

      <div>
        <label className="mb-1 block text-sm font-medium text-ink">User</label>
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} · {u.email} ({ROLE_LABELS[u.role]})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-ink">New password</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
          <button
            type="button"
            onClick={() => setPassword(generatePassword())}
            className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-ink/70 ring-1 ring-ink/15 hover:bg-ink/5"
          >
            Generate
          </button>
        </div>
      </div>

      {error ? <p className="text-error text-sm">{error}</p> : null}

      {done ? (
        <div className="rounded-md bg-pine/10 p-3 text-sm ring-1 ring-pine/20">
          <p className="font-medium text-pine">Password updated for {done.email}</p>
          <p className="mt-1 text-ink/70">
            New password: <span className="font-mono font-medium text-ink">{done.password}</span>
          </p>
          <p className="mt-1 text-xs text-ink/55">
            Share it with them now — it is stored hashed and cannot be shown again.
          </p>
        </div>
      ) : null}

      <button type="button" onClick={() => void handleReset()} disabled={busy} className="btn-primary">
        {busy ? 'Resetting…' : 'Reset password'}
      </button>
    </div>
  );
}
