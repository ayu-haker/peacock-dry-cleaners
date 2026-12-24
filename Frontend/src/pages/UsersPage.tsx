import { useEffect, useMemo, useState } from 'react';
import { Card } from '../components/Card';
import { TextField } from '../components/TextField';
import { PasswordField } from '../components/PasswordField';
import { PhoneField } from '../components/PhoneField';
import { useAuth } from '../hooks/useAuth';
import { CAPABILITIES, ROLE_DEFAULT_CAPS, can } from '../lib/permissions';
import { extractErrorMessage } from '../lib/apiError';
import * as usersApi from '../api/users';
import type { ManagedUser } from '../api/users';
import type { Capability, UserRole } from '../api/auth';

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'HQ Admin',
  store_manager: 'Store Manager',
  counter_staff: 'Counter Staff',
  rider: 'Rider',
};

export default function UsersPage() {
  const { user: me } = useAuth();
  const isHq = me?.role === 'super_admin';
  // Only capabilities the current user holds can be granted to others.
  const grantable = useMemo(() => CAPABILITIES.filter((c) => can(me, c.cap)), [me]);
  const grantableCaps = grantable.map((c) => c.cap);
  const roleOptions: UserRole[] = isHq
    ? ['super_admin', 'store_manager', 'counter_staff', 'rider']
    : ['store_manager', 'counter_staff', 'rider'];

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setUsers(await usersApi.listUsers());
  }

  useEffect(() => {
    void (async () => {
      try {
        await refresh();
      } catch (e) {
        setError(extractErrorMessage(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <p className="py-10 text-center text-sm text-ink/50">Loading…</p>;

  return (
    <div>
      <h1 className="mb-1 text-2xl">Users</h1>
      <p className="mb-6 text-sm text-ink/60">
        {isHq ? 'Create HQ-centre staff logins' : 'Create staff logins for your store'} and tick exactly what each one
        can access. Each centre manages its own users, logins and passwords.
      </p>
      {error ? <p className="mb-4 text-sm text-rust">{error}</p> : null}

      <CreateUser
        roleOptions={roleOptions}
        grantable={grantable}
        grantableCaps={grantableCaps}
        onCreated={() => void refresh()}
      />

      <h2 className="mb-3 mt-8 font-display text-lg font-medium text-ink">Existing users</h2>
      <div className="space-y-2">
        {users.map((u) => (
          <UserRow key={u.id} u={u} me={me?.id} grantable={grantable} grantableCaps={grantableCaps} onChanged={() => void refresh()} />
        ))}
        {users.length === 0 ? <p className="text-sm text-ink/50">No users yet.</p> : null}
      </div>
    </div>
  );
}

const fieldCls =
  'w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine';

function CapabilityTicks({
  grantable,
  value,
  onChange,
}: {
  grantable: Array<{ cap: Capability; label: string; hint: string }>;
  value: Capability[];
  onChange: (next: Capability[]) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
      {grantable.map((c) => (
        <label key={c.cap} className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={value.includes(c.cap)}
            onChange={(e) => onChange(e.target.checked ? [...value, c.cap] : value.filter((x) => x !== c.cap))}
            className="mt-0.5 h-4 w-4 accent-pine"
          />
          <span>
            {c.label}
            <span className="block text-xs text-ink/50">{c.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

function CreateUser({
  roleOptions,
  grantable,
  grantableCaps,
  onCreated,
}: {
  roleOptions: UserRole[];
  grantable: Array<{ cap: Capability; label: string; hint: string }>;
  grantableCaps: Capability[];
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [dialCode, setDialCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(roleOptions[roleOptions.length - 1]);
  const [caps, setCaps] = useState<Capability[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Pre-tick the role's defaults (only the ones this admin can actually grant).
  function pickRole(r: UserRole) {
    setRole(r);
    setCaps(ROLE_DEFAULT_CAPS[r].filter((c) => grantableCaps.includes(c)));
  }

  async function submit() {
    setErr(null);
    if (phone.replace(/\D/g, '').length < 7) {
      setErr('Enter a valid phone number.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.createUser({
        name,
        email,
        phone,
        dialCode,
        password,
        role,
        permissions: caps,
      });
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setCaps([]);
      setOpen(false);
      onCreated();
    } catch (e) {
      setErr(extractErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-cta">
        + Add user
      </button>
    );
  }

  return (
    <Card>
      <h2 className="mb-3 font-display text-lg font-medium text-ink">New user</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label="Name" value={name} onChange={setName} required />
        <TextField label="Email" type="email" value={email} onChange={setEmail} required />
        <PhoneField label="Phone" dialCode={dialCode} phone={phone} onDialCode={setDialCode} onPhone={setPhone} required />
        <PasswordField label="Password" autoComplete="new-password" value={password} onChange={setPassword} required />
        <div>
          <label className="mb-1 block text-sm font-medium text-ink">Role</label>
          <select value={role} onChange={(e) => pickRole(e.target.value as UserRole)} className={fieldCls}>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-1.5 text-sm font-medium text-ink">Access</p>
        <CapabilityTicks grantable={grantable} value={caps} onChange={setCaps} />
      </div>

      {err ? <p className="mt-3 text-sm text-rust">{err}</p> : null}
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={saving} className="btn-primary">
          {saving ? 'Creating…' : 'Create user'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5">
          Cancel
        </button>
      </div>
    </Card>
  );
}

function UserRow({
  u,
  me,
  grantable,
  grantableCaps,
  onChanged,
}: {
  u: ManagedUser;
  me: string | undefined;
  grantable: Array<{ cap: Capability; label: string; hint: string }>;
  grantableCaps: Capability[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [caps, setCaps] = useState<Capability[]>(u.permissions);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [newPw, setNewPw] = useState('');
  const [pwDone, setPwDone] = useState(false);
  const isSelf = me === u.id;
  const isAdmin = u.role === 'super_admin';

  async function save(patch: { permissions?: Capability[]; isActive?: boolean }) {
    setBusy(true);
    setErr(null);
    try {
      await usersApi.updateUser(u.id, patch);
      setEditing(false);
      onChanged();
    } catch (e) {
      setErr(extractErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (newPw.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await usersApi.resetUserPassword(u.id, newPw);
      setNewPw('');
      setResetting(false);
      setPwDone(true);
    } catch (e) {
      setErr(extractErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={u.isActive ? '' : 'opacity-60'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium text-ink">
            {u.name} <span className="text-xs font-normal text-ink/50">· {ROLE_LABELS[u.role]}</span>
            {u.isActive ? null : <span className="ml-2 rounded bg-rust/10 px-1 text-xs text-rust">Inactive</span>}
          </p>
          <p className="text-xs text-ink/50">{u.email}</p>
          <p className="mt-0.5 text-xs text-ink/60">{u.permissions.map((c) => c.replace('_', ' ')).join(' · ') || 'no access'}</p>
        </div>
        {isAdmin ? (
          <span className="text-xs text-ink/50">Owner · protected</span>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => { setCaps(u.permissions); setResetting(false); setErr(null); setEditing((v) => !v); }} className="text-sm font-medium text-pine hover:underline">
              {editing ? 'Close' : 'Edit access'}
            </button>
            <button type="button" onClick={() => { setEditing(false); setErr(null); setPwDone(false); setResetting((v) => !v); }} className="text-sm font-medium text-pine hover:underline">
              {resetting ? 'Close' : 'Reset password'}
            </button>
            {isSelf ? null : (
              <button
                type="button"
                onClick={() => void save({ isActive: !u.isActive })}
                disabled={busy}
                className={'text-sm font-medium hover:underline ' + (u.isActive ? 'text-rust' : 'text-pine')}
              >
                {u.isActive ? 'Deactivate' : 'Activate'}
              </button>
            )}
          </div>
        )}
      </div>

      {pwDone ? <p className="mt-2 text-sm text-pine">Password updated. Share the new password with {u.name}.</p> : null}

      {editing && !isAdmin ? (
        <div className="mt-3 border-t border-ink/10 pt-3">
          <CapabilityTicks grantable={grantable} value={caps.filter((c) => grantableCaps.includes(c))} onChange={setCaps} />
          {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
          <button type="button" onClick={() => void save({ permissions: caps })} disabled={busy} className="btn-primary mt-3 px-4 py-1.5 text-sm">
            {busy ? 'Saving…' : 'Save access'}
          </button>
        </div>
      ) : null}

      {resetting && !isAdmin ? (
        <div className="mt-3 border-t border-ink/10 pt-3">
          <p className="mb-2 text-sm text-ink/60">Set a new login password for {u.name}.</p>
          <PasswordField label="New password" autoComplete="new-password" value={newPw} onChange={setNewPw} />
          {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
          <button type="button" onClick={() => void resetPassword()} disabled={busy} className="btn-primary mt-3 px-4 py-1.5 text-sm">
            {busy ? 'Saving…' : 'Set password'}
          </button>
        </div>
      ) : null}
    </Card>
  );
}
