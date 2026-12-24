import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/axios';
import { Badge } from '../components/Badge';
import { Card } from '../components/Card';
import { Modal } from '../components/Modal';
import { Tabs } from '../components/Tabs';
import { CreateStoreForm } from '../features/stores/components/CreateStoreForm';
import { EditStoreForm } from '../features/stores/components/EditStoreForm';
import { ResetPasswordPanel } from '../features/stores/components/ResetPasswordPanel';
import { extractErrorMessage } from '../lib/apiError';
import * as storesApi from '../api/stores';
import type { Store } from '../api/stores';

function nextSuggestedCode(stores: Store[]): string {
  return `NL${String(stores.length + 1).padStart(2, '0')}`;
}

/** HQ / plant store: protected (flag, or the reserved NL01 code) — mirrors the server. */
function isHq(store: Store): boolean {
  return store.isHeadquarters === true || store.code === 'NL01';
}

export default function StoresPage() {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Store | null>(null);
  const [editTab, setEditTab] = useState<'details' | 'access'>('details');
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Admin UPI Settings
  const [upiId, setUpiId] = useState('namastelondonts4@okaxis');
  const [upiPayeeName, setUpiPayeeName] = useState('Peacock Dry Cleaners');
  const [helplinePhone, setHelplinePhone] = useState('7234081371');
  const [savingUpi, setSavingUpi] = useState(false);

  async function loadStores() {
    setLoading(true);
    try {
      const [list, upiRes] = await Promise.all([
        storesApi.listStores(),
        api.get('/stores/upi-config').catch(() => null),
      ]);
      setStores(list);
      if (upiRes?.data?.data) {
        setUpiId(upiRes.data.data.upiId || 'namastelondonts4@okaxis');
        setUpiPayeeName(upiRes.data.data.upiPayeeName || 'Peacock Dry Cleaners');
        setHelplinePhone(upiRes.data.data.helplinePhone || '7234081371');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveUpi(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSavingUpi(true);
    try {
      const res = await api.patch('/stores/upi-config', { upiId, upiPayeeName, helplinePhone });
      setUpiId(res.data.data.upiId);
      setUpiPayeeName(res.data.data.upiPayeeName);
      setHelplinePhone(res.data.data.helplinePhone);
      setBanner({ tone: 'ok', text: `UPI Payment ID updated to ${res.data.data.upiId}` });
    } catch (err) {
      setBanner({ tone: 'err', text: extractErrorMessage(err) || 'Failed to update UPI settings.' });
    } finally {
      setSavingUpi(false);
    }
  }

  useEffect(() => {
    void loadStores();
  }, []);

  async function runAction(store: Store, action: () => Promise<unknown>, okText: string) {
    setBanner(null);
    setBusyId(store._id);
    try {
      await action();
      setBanner({ tone: 'ok', text: okText });
      await loadStores();
    } catch (err) {
      setBanner({ tone: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  function handleToggleActive(store: Store) {
    if (store.isActive) {
      if (!window.confirm(`Deactivate ${store.name}? Its staff will be signed out and unable to log in. Records are kept and you can reactivate anytime.`)) {
        return;
      }
      void runAction(store, () => storesApi.deactivateStore(store._id), `${store.name} deactivated.`);
    } else {
      void runAction(store, () => storesApi.reactivateStore(store._id), `${store.name} reactivated.`);
    }
  }

  function handleDelete(store: Store) {
    if (!window.confirm(`Permanently delete ${store.name}? This only works for a store with no orders or customers.`)) {
      return;
    }
    void runAction(store, () => storesApi.deleteStore(store._id), `${store.name} deleted.`);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Stores</h1>
        <button type="button" className="btn-cta" onClick={() => setCreating(true)}>
          + Add store
        </button>
      </div>

      {banner ? (
        <p className={`mb-4 text-sm font-medium ${banner.tone === 'ok' ? 'text-pine' : 'text-error'}`}>
          {banner.text}
        </p>
      ) : null}

      <Card className="mb-6">
        <h2 className="mb-1 font-display text-lg font-semibold text-ink">UPI Payment Settings</h2>
        <p className="mb-4 text-xs text-ink/65">
          All customer UPI payments, QR codes, and WhatsApp bills use this UPI ID.
        </p>
        <form onSubmit={(e) => void handleSaveUpi(e)} className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink/70">Active UPI ID</label>
            <input
              type="text"
              required
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="business@okaxis"
              className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink/70">Payee Business Name</label>
            <input
              type="text"
              required
              value={upiPayeeName}
              onChange={(e) => setUpiPayeeName(e.target.value)}
              className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink/70">Helpline / GPay Number</label>
            <input
              type="tel"
              maxLength={10}
              required
              value={helplinePhone}
              onChange={(e) => setHelplinePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink"
            />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" disabled={savingUpi} className="btn-primary text-sm">
              {savingUpi ? 'Saving...' : 'Save UPI Settings'}
            </button>
          </div>
        </form>
      </Card>

      {loading ? (
        <p className="text-ink/60">Loading…</p>
      ) : stores.length === 0 ? (
        <p className="text-ink/60">No stores yet.</p>
      ) : (
        <div className="space-y-3">
          {stores.map((store) => (
            <Card key={store._id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    {store.name} <span className="text-ink/50">· {store.code}</span>
                  </p>
                  <p className="text-sm text-ink/60">
                    {store.address.city}, {store.address.state} · {store.phone}
                  </p>
                  <p className="text-sm text-ink/60">
                    {store.gstin ? `GSTIN: ${store.gstin}` : 'GSTIN: not registered'}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="flex items-center gap-2">
                    {isHq(store) ? <Badge tone="pine">HQ · Plant</Badge> : null}
                    <Badge tone={store.isActive ? 'pine' : 'error'}>{store.isActive ? 'Active' : 'Deactivated'}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setEditTab('details');
                        setEditing(store);
                      }}
                      className="font-medium text-pine hover:underline"
                    >
                      Edit
                    </button>
                    {/* The HQ / plant store is protected — deactivate & delete are
                        blocked on the server + DB too; here they're shown disabled
                        and dimmed so it's clear they can't be used. */}
                    {isHq(store) ? (
                      <>
                        <span
                          aria-disabled="true"
                          title="The HQ / plant store is protected — it can't be deactivated."
                          className="cursor-not-allowed font-medium text-ink/70 opacity-40 select-none"
                        >
                          Deactivate
                        </span>
                        <span
                          aria-disabled="true"
                          title="The HQ / plant store is protected — it can't be deleted."
                          className="text-error cursor-not-allowed font-medium opacity-40 select-none"
                        >
                          Delete
                        </span>
                        <span className="rounded bg-ink/5 px-1.5 py-0.5 text-[11px] font-medium text-ink/50">🔒 Protected</span>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyId === store._id}
                          onClick={() => handleToggleActive(store)}
                          className="font-medium text-ink/70 hover:underline disabled:opacity-50"
                        >
                          {store.isActive ? 'Deactivate' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === store._id}
                          onClick={() => handleDelete(store)}
                          className="text-error font-medium hover:underline disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {creating ? (
        <Modal title="New franchise store" size="lg" onClose={() => setCreating(false)}>
          <CreateStoreForm
            suggestedCode={nextSuggestedCode(stores)}
            onCreated={(store, ownerEmail) => {
              setCreating(false);
              setBanner({ tone: 'ok', text: `${store.name} (${store.code}) created. Owner signs in with ${ownerEmail}.` });
              void loadStores();
            }}
          />
        </Modal>
      ) : null}

      {editing ? (
        <Modal title={`Edit ${editing.name}`} size="lg" onClose={() => setEditing(null)}>
          <div className="mb-4">
            <Tabs
              options={[
                { value: 'details', label: 'Store details' },
                { value: 'access', label: 'Login & password' },
              ]}
              value={editTab}
              onChange={setEditTab}
            />
          </div>

          {editTab === 'details' ? (
            <EditStoreForm
              store={editing}
              onCancel={() => setEditing(null)}
              onSaved={(store) => {
                setEditing(null);
                setBanner({ tone: 'ok', text: `${store.name} updated.` });
                void loadStores();
              }}
            />
          ) : (
            <ResetPasswordPanel storeId={editing._id} />
          )}
        </Modal>
      ) : null}
    </div>
  );
}
