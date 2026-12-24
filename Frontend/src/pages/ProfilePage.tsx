import { useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Card } from '../components/Card';
import { TextField } from '../components/TextField';
import { PasswordField } from '../components/PasswordField';
import { useAuth } from '../hooks/useAuth';
import { ROLE_LABELS } from '../lib/constants';
import { extractErrorMessage } from '../lib/apiError';
import { fileToAvatarDataUri } from '../lib/image';
import { brand } from '../config/brand';
import * as authApi from '../api/auth';

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // HQ-only: edit details + change password.
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsMsg, setDetailsMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [pw, setPw] = useState({ current: '', next: '' });
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) {
    return <p className="py-10 text-center text-sm text-ink/50">Loading…</p>;
  }

  const canEdit = user.role === 'super_admin';

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const dataUri = await fileToAvatarDataUri(file);
      setUser(await authApi.updateAvatar(dataUri));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update photo.');
    } finally {
      setUploading(false);
    }
  }

  async function handleRemovePhoto() {
    setError(null);
    setUploading(true);
    try {
      setUser(await authApi.updateAvatar(null));
    } catch {
      setError('Could not remove photo.');
    } finally {
      setUploading(false);
    }
  }

  function startEditing() {
    if (!user) return;
    setForm({ name: user.name, email: user.email, phone: user.phone });
    setDetailsMsg(null);
    setEditing(true);
  }

  async function saveDetails() {
    setDetailsMsg(null);
    setSavingDetails(true);
    try {
      const updated = await authApi.updateProfile({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
      });
      setUser(updated);
      setEditing(false);
      setDetailsMsg({ ok: true, text: 'Profile updated.' });
    } catch (err) {
      setDetailsMsg({ ok: false, text: extractErrorMessage(err) });
    } finally {
      setSavingDetails(false);
    }
  }

  async function changePassword() {
    setPwMsg(null);
    if (pw.next.length < 8) {
      setPwMsg({ ok: false, text: 'New password must be at least 8 characters.' });
      return;
    }
    setSavingPw(true);
    try {
      await authApi.changePassword(pw.current, pw.next);
      setPw({ current: '', next: '' });
      setPwMsg({ ok: true, text: 'Password changed.' });
    } catch (err) {
      setPwMsg({ ok: false, text: extractErrorMessage(err) });
    } finally {
      setSavingPw(false);
    }
  }

  const readOnlyRows: Array<{ label: string; value: string }> = [
    { label: 'Name', value: user.name },
    { label: 'Email', value: user.email },
    { label: 'Phone', value: user.phone },
    { label: 'Role', value: ROLE_LABELS[user.role] },
    {
      label: 'Store',
      value: user.storeName ? `${user.storeName}${user.storeCode ? ` · ${user.storeCode}` : ''}` : '— (HQ)',
    },
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-2xl">My Profile</h1>

      {/* Avatar */}
      <Card className="mb-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            aria-label="Change profile photo"
            className="group relative rounded-full"
          >
            <Avatar name={user.name} src={user.avatarUrl} size={96} />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/50 text-xs font-medium text-cream opacity-0 transition-opacity group-hover:opacity-100">
              {uploading ? '…' : 'Change'}
            </span>
          </button>

          <div className="text-center sm:text-left">
            <p className="font-display text-lg font-medium text-ink">{user.name}</p>
            <p className="text-sm text-ink/60">{ROLE_LABELS[user.role]}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-3 text-sm sm:justify-start">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="font-medium text-pine hover:underline disabled:opacity-50"
              >
                {uploading ? 'Uploading…' : 'Change photo'}
              </button>
              {user.avatarUrl ? (
                <button
                  type="button"
                  onClick={() => void handleRemovePhoto()}
                  disabled={uploading}
                  className="text-error font-medium hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>

          <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => void handleFile(e)} className="hidden" />
        </div>
        {error ? <p className="text-error mt-3 text-sm">{error}</p> : null}
      </Card>

      {/* Account details */}
      <Card className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-medium text-ink">Account details</h2>
          {canEdit && !editing ? (
            <button type="button" onClick={startEditing} className="text-sm font-medium text-pine hover:underline">
              Edit
            </button>
          ) : (
            !canEdit && <span className="text-xs text-ink/50">Managed by {brand.name}</span>
          )}
        </div>

        {canEdit && editing ? (
          <div className="space-y-4">
            <TextField label="Name" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} required />
            <TextField label="Email" type="email" value={form.email} onChange={(v) => setForm((f) => ({ ...f, email: v }))} required />
            <TextField label="Phone" value={form.phone} onChange={(v) => setForm((f) => ({ ...f, phone: v }))} required />
            <div className="flex gap-2">
              <button type="button" disabled={savingDetails} onClick={() => void saveDetails()} className="btn-primary">
                {savingDetails ? 'Saving…' : 'Save changes'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <dl className="divide-y divide-ink/10 text-sm">
            {readOnlyRows.map((row) => (
              <div key={row.label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink/60">{row.label}</dt>
                <dd className="text-right font-medium text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {detailsMsg ? (
          <p className={`mt-3 text-sm ${detailsMsg.ok ? 'text-pine' : 'text-error'}`}>{detailsMsg.text}</p>
        ) : null}
        {!canEdit ? (
          <p className="mt-3 text-xs text-ink/50">
            Only your photo can be changed here. To update any other detail, contact {brand.name}.
          </p>
        ) : null}
      </Card>

      {/* Change password — HQ only */}
      {canEdit ? (
        <Card className="mb-6">
          <h2 className="mb-3 font-display text-lg font-medium text-ink">Change password</h2>
          <div className="space-y-4">
            <PasswordField
              label="Current password"
              value={pw.current}
              onChange={(v) => setPw((p) => ({ ...p, current: v }))}
              autoComplete="current-password"
            />
            <PasswordField
              label="New password"
              value={pw.next}
              onChange={(v) => setPw((p) => ({ ...p, next: v }))}
              autoComplete="new-password"
            />
            <button
              type="button"
              disabled={savingPw || !pw.current || !pw.next}
              onClick={() => void changePassword()}
              className="btn-primary"
            >
              {savingPw ? 'Saving…' : 'Change password'}
            </button>
          </div>
          {pwMsg ? <p className={`mt-3 text-sm ${pwMsg.ok ? 'text-pine' : 'text-error'}`}>{pwMsg.text}</p> : null}
        </Card>
      ) : null}

      <button type="button" onClick={() => void logout()} className="btn-primary">
        Sign out
      </button>
    </div>
  );
}
