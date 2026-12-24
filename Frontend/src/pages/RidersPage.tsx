import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Card } from '../components/Card';
import { Modal } from '../components/Modal';
import { InteractiveMap } from '../components/InteractiveMap';
import { useAuth } from '../hooks/useAuth';
import { brand } from '../config/brand';
import {
  allotOrderToRider,
  createRider,
  fetchRiders,
  fetchRiderTasks,
  updateRiderLiveLocation,
  updateRiderProgress,
  type RiderPartner,
  type RiderTaskOrder,
} from '../api/riders';

const STATUS_BADGE: Record<string, string> = {
  unassigned: 'bg-amber-50 text-amber-800 border border-amber-200',
  assigned: 'bg-slate-100 text-slate-800 border border-slate-200',
  out_for_pickup: 'bg-teal-50 text-teal-800 border border-teal-200',
  picked_up: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  out_for_delivery: 'bg-sky-50 text-sky-800 border border-sky-200',
  delivered: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
};

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'unassigned', label: 'Unassigned' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'out_for_pickup', label: 'On Way' },
  { id: 'picked_up', label: 'Picked Up' },
  { id: 'delivered', label: 'Delivered' },
];

export default function RidersPage() {
  const { user, logout } = useAuth();
  const isRiderUser = user?.role === 'rider';

  const [viewMode, setViewMode] = useState<'dispatch' | 'phone'>(isRiderUser ? 'phone' : 'dispatch');
  const [riders, setRiders] = useState<RiderPartner[]>([]);
  const [orders, setOrders] = useState<RiderTaskOrder[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRiderPreview, setSelectedRiderPreview] = useState<string>('');
  const [draftAllot, setDraftAllot] = useState<Record<string, { riderId: string; taskType: 'pickup' | 'delivery' }>>({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');

  // Live Rider GPS sharing
  const [sharingLive, setSharingLive] = useState(false);
  const [liveStatusText, setLiveStatusText] = useState<string | null>(null);
  const [riderCoords, setRiderCoords] = useState<{ lat: number; lng: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const [trackRiderModal, setTrackRiderModal] = useState<RiderPartner | null>(null);
  const [orderMapModal, setOrderMapModal] = useState<RiderTaskOrder | null>(null);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }

  async function loadData() {
    setLoading(true);
    try {
      const [rList, tList] = await Promise.all([
        isRiderUser ? Promise.resolve([]) : fetchRiders(),
        fetchRiderTasks({ riderStatus: statusFilter }),
      ]);
      setRiders(rList);
      if (rList.length > 0 && !selectedRiderPreview) {
        setSelectedRiderPreview(rList[0]._id);
      }
      setOrders(tList);
    } catch {
      notify('Could not load rider tasks. Please refresh.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [statusFilter]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  function toggleLiveLocation() {
    if (sharingLive) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      setSharingLive(false);
      setLiveStatusText('Live location sharing paused.');
      return;
    }

    if (!navigator.geolocation) {
      setLiveStatusText('GPS is not supported on this device.');
      return;
    }

    setSharingLive(true);
    setLiveStatusText('Starting live GPS tracking...');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy);
        setRiderCoords({ lat, lng });
        void updateRiderLiveLocation(lat, lng, acc)
          .then(() => {
            setLiveStatusText(`Live GPS active (${lat}, ${lng}) • Updated ${new Date().toLocaleTimeString('en-IN')}`);
          })
          .catch(() => {
            setLiveStatusText('Failed to sync live location.');
          });
      },
      () => {
        setLiveStatusText('Location permission denied. Enable GPS to share live location.');
        setSharingLive(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }

  function openInAppOrderMap(ord: RiderTaskOrder) {
    setOrderMapModal(ord);
    if (!riderCoords && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setRiderCoords({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          });
        },
        () => {},
        { enableHighAccuracy: true, timeout: 8000 },
      );
    }
  }

  async function handleAllot(orderId: string) {
    try {
      const draft = draftAllot[orderId];
      const riderId = draft?.riderId || riders[0]?._id;
      const taskType = draft?.taskType || 'pickup';
      if (!riderId) return notify('Select a delivery partner first.');

      await allotOrderToRider({ orderId, riderId, taskType });
      notify('Delivery partner allotted.');
      await loadData();
    } catch {
      notify('Failed to allot delivery partner.');
    }
  }

  async function handleProgress(
    orderId: string,
    nextStatus: 'out_for_pickup' | 'picked_up' | 'out_for_delivery' | 'delivered',
  ) {
    try {
      await updateRiderProgress(orderId, nextStatus);
      notify(`Updated to ${nextStatus.replace(/_/g, ' ')}`);
      await loadData();
    } catch {
      notify('Could not update task status.');
    }
  }

  async function handleAddRider(e: FormEvent) {
    e.preventDefault();
    try {
      await createRider({ name: newName, phone: newPhone, email: newEmail });
      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      notify('Delivery partner added.');
      await loadData();
    } catch {
      notify('Failed to add delivery partner.');
    }
  }

  const phoneOrders = isRiderUser
    ? orders
    : orders.filter((o) => !selectedRiderPreview || o.assignedRiderId === selectedRiderPreview);

  const riderContent = (
    <div className="mx-auto max-w-2xl space-y-4 px-3 pb-24 pt-4 sm:px-4">
      {!isRiderUser ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-ink sm:text-2xl">
              Delivery Partners &amp; Allotment
            </h1>
            <p className="text-xs text-ink/60">Pickup &amp; delivery dispatch for Lucknow</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="grid grid-cols-2 rounded-lg bg-ink/5 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('dispatch')}
                className={`rounded-md px-3 py-1.5 ${viewMode === 'dispatch' ? 'bg-pine text-white' : 'text-ink/70'}`}
              >
                Dispatch
              </button>
              <button
                type="button"
                onClick={() => setViewMode('phone')}
                className={`rounded-md px-3 py-1.5 ${viewMode === 'phone' ? 'bg-pine text-white' : 'text-ink/70'}`}
              >
                Rider Phone UI
              </button>
            </div>
            <button type="button" onClick={() => setShowAddModal(true)} className="btn-primary text-xs">
              + Add Partner
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="rounded-xl bg-pine px-4 py-3 text-sm font-semibold text-white shadow">{toast}</div>
      ) : null}

      {viewMode === 'dispatch' && !isRiderUser ? (
        <>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {riders.map((r) => {
              const hasLive = Boolean(r.liveLocation?.lat && r.liveLocation?.lng);
              return (
                <div
                  key={r._id}
                  className="min-w-[230px] shrink-0 rounded-xl border border-ink/10 bg-white p-3.5 shadow-sm"
                >
                  <div className="font-semibold text-ink">{r.name}</div>
                  <a href={`tel:${r.phone}`} className="text-xs font-medium text-pine underline">
                    {r.phone}
                  </a>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                      {r.activeTasks} Active
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                      {r.completedTasks} Done
                    </span>
                    {hasLive ? (
                      <button
                        type="button"
                        onClick={() => setTrackRiderModal(r)}
                        className="rounded-full border border-pine/30 bg-pine/10 px-2 py-0.5 font-semibold text-pine"
                      >
                        Track Live
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  statusFilter === t.id ? 'bg-pine text-white' : 'border border-ink/10 bg-white text-ink/70'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loading ? (
            <Card>
              <p className="text-sm text-ink/60">Loading orders...</p>
            </Card>
          ) : orders.length === 0 ? (
            <Card>
              <p className="text-sm text-ink/60">No orders in this filter.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const draft = draftAllot[ord._id] || {
                  riderId: ord.assignedRiderId || riders[0]?._id || '',
                  taskType: ord.riderTaskType || 'pickup',
                };
                return (
                  <Card key={ord._id}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display font-semibold text-ink">{ord.orderRef}</span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                              STATUS_BADGE[ord.riderStatus || 'unassigned'] || 'bg-ink/10 text-ink'
                            }`}
                          >
                            {(ord.riderStatus || 'unassigned').replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-medium text-ink">
                          {ord.customerId?.name || 'Customer'} |{' '}
                          {ord.customerId?.phone ? (
                            <a href={`tel:${ord.customerId.phone}`} className="text-pine underline">
                              {ord.customerId.phone}
                            </a>
                          ) : null}
                        </div>
                        <div className="text-xs text-ink/60">
                          {ord.customerId?.address || 'Lucknow'} {ord.customerId?.pincode ? `(${ord.customerId.pincode})` : ''}
                        </div>
                        {ord.notes ? <div className="mt-1 text-xs text-ink/70">{ord.notes}</div> : null}
                      </div>
                      {ord.assignedRiderName ? (
                        <span className="rounded-lg bg-pine/10 px-2.5 py-1 text-xs font-semibold text-pine">
                          Assigned: {ord.assignedRiderName}
                        </span>
                      ) : null}
                      {ord.whatsappUrl ? (
                        <a
                          href={ord.whatsappUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-pine/30 bg-white px-2.5 py-1 text-xs font-semibold text-pine hover:bg-pine/5"
                        >
                          WhatsApp Bill
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openInAppOrderMap(ord)}
                        className="rounded-lg border border-ink/20 bg-cream px-2.5 py-1 text-xs font-semibold text-ink hover:bg-ink/5"
                      >
                        {ord.pickupLocation?.lat || ord.customerId?.location?.lat ? 'Customer GPS Map' : 'View Map'}
                      </button>
                    </div>

                    <div className="mt-3 grid gap-2 border-t border-ink/10 pt-3 sm:grid-cols-[1fr_auto_auto]">
                      <select
                        value={draft.riderId}
                        onChange={(e) =>
                          setDraftAllot((prev) => ({
                            ...prev,
                            [ord._id]: { ...draft, riderId: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg border border-ink/20 bg-cream px-3 py-2 text-sm"
                      >
                        {riders.map((r) => (
                          <option key={r._id} value={r._id}>
                            {r.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={draft.taskType}
                        onChange={(e) =>
                          setDraftAllot((prev) => ({
                            ...prev,
                            [ord._id]: { ...draft, taskType: e.target.value as 'pickup' | 'delivery' },
                          }))
                        }
                        className="rounded-lg border border-ink/20 bg-cream px-3 py-2 text-sm"
                      >
                        <option value="pickup">Pickup</option>
                        <option value="delivery">Delivery</option>
                      </select>

                      <button type="button" onClick={() => void handleAllot(ord._id)} className="btn-primary text-sm">
                        {ord.assignedRiderId ? 'Re-Allot' : 'Allot Partner'}
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {isRiderUser ? (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-ink">Live Location Sharing</div>
                  <div className="text-xs text-ink/65">
                    {liveStatusText || 'Share your live GPS so customers and dispatch can track pickup/delivery.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleLiveLocation}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                    sharingLive ? 'bg-rust text-white' : 'bg-pine text-white'
                  }`}
                >
                  {sharingLive ? 'Stop Live GPS' : 'Start Live GPS'}
                </button>
              </div>
            </Card>
          ) : null}

          {!isRiderUser && riders.length > 0 ? (
            <Card>
              <label className="mb-1 block text-xs font-semibold text-ink/70">Previewing Rider Phone UI for:</label>
              <select
                value={selectedRiderPreview}
                onChange={(e) => setSelectedRiderPreview(e.target.value)}
                className="w-full rounded-lg border border-ink/20 bg-cream px-3 py-2.5 text-sm font-medium"
              >
                {riders.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name} ({r.activeTasks} active)
                  </option>
                ))}
              </select>
            </Card>
          ) : null}

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {FILTER_TABS.filter((t) => t.id !== 'unassigned').map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold ${
                  statusFilter === t.id ? 'bg-pine text-white' : 'border border-ink/10 bg-white text-ink/70'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loading ? (
            <Card>
              <p className="text-sm text-ink/60">Loading your tasks...</p>
            </Card>
          ) : phoneOrders.length === 0 ? (
            <Card>
              <p className="text-sm text-ink/60">No tasks assigned right now.</p>
            </Card>
          ) : (
            phoneOrders.map((ord) => {
              const custLat = ord.pickupLocation?.lat ?? ord.customerId?.location?.lat ?? null;
              const custLng = ord.pickupLocation?.lng ?? ord.customerId?.location?.lng ?? null;
              const hasGps = Boolean(custLat && custLng);
              const fallbackCenter =
                ord.customerId?.pincode === '226001' || ord.pickupZone?.toLowerCase().includes('hazratganj')
                  ? { lat: 26.8467, lng: 80.9462 }
                  : ord.customerId?.pincode === '226010' || ord.pickupZone?.toLowerCase().includes('gomti')
                    ? { lat: 26.8500, lng: 80.9960 }
                    : { lat: 26.9065, lng: 80.9585 };
              const mapLat = hasGps ? custLat! : fallbackCenter.lat;
              const mapLng = hasGps ? custLng! : fallbackCenter.lng;
              return (
                <Card key={ord._id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-bold text-ink">{ord.orderRef}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            hasGps
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          {hasGps ? 'Exact GPS Pin' : 'Area Map'}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-ink">{ord.customerId?.name}</div>
                      <div className="text-xs text-ink/65">
                        {ord.customerId?.address || 'Lucknow'} {ord.customerId?.pincode ? `(${ord.customerId.pincode})` : ''}
                      </div>
                      {ord.notes ? <div className="mt-1.5 rounded bg-ink/5 px-2.5 py-1.5 text-xs text-ink/80">{ord.notes}</div> : null}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                        STATUS_BADGE[ord.riderStatus || 'unassigned'] || 'bg-ink/10'
                      }`}
                    >
                      {(ord.riderStatus || 'unassigned').replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1">
                    <InteractiveMap
                      lat={mapLat}
                      lng={mapLng}
                      zoom={hasGps ? 16 : 14}
                      heightClass="h-44"
                      interactive={false}
                      secondaryPin={riderCoords ? { ...riderCoords, label: 'You' } : null}
                    />
                    {riderCoords ? (
                      <div className="text-[11px] text-ink/65">
                        Teal Pin: Customer | Gold Pin: Your Live Location
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {ord.customerId?.phone ? (
                      <a
                        href={`tel:${ord.customerId.phone}`}
                        className="flex items-center justify-center rounded-xl border border-pine/30 bg-pine/5 py-3 text-sm font-semibold text-pine"
                      >
                        Call Customer
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openInAppOrderMap(ord)}
                      className="flex items-center justify-center rounded-xl border border-ink/15 bg-cream py-3 text-sm font-semibold text-ink hover:bg-ink/5"
                    >
                      Show Route Map
                    </button>
                  </div>

                  <div className="mt-2">
                    {ord.riderStatus === 'assigned' ? (
                      <button
                        type="button"
                        onClick={() => void handleProgress(ord._id, 'out_for_pickup')}
                        className="btn-primary w-full py-3 text-sm"
                      >
                        Start Pickup
                      </button>
                    ) : null}
                    {ord.riderStatus === 'out_for_pickup' ? (
                      <button
                        type="button"
                        onClick={() => void handleProgress(ord._id, 'picked_up')}
                        className="btn-primary w-full py-3 text-sm"
                      >
                        Mark Picked Up
                      </button>
                    ) : null}
                    {ord.riderStatus === 'picked_up' ? (
                      <button
                        type="button"
                        onClick={() => void handleProgress(ord._id, 'out_for_delivery')}
                        className="btn-primary w-full py-3 text-sm"
                      >
                        Out for Delivery
                      </button>
                    ) : null}
                    {ord.riderStatus === 'out_for_delivery' ? (
                      <button
                        type="button"
                        onClick={() => void handleProgress(ord._id, 'delivered')}
                        className="btn-primary w-full py-3 text-sm"
                      >
                        Mark Delivered
                      </button>
                    ) : null}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {orderMapModal ? (
        <Modal title={`Route Map - ${orderMapModal.orderRef}`} onClose={() => setOrderMapModal(null)}>
          {(() => {
            const cLat = orderMapModal.pickupLocation?.lat ?? orderMapModal.customerId?.location?.lat ?? null;
            const cLng = orderMapModal.pickupLocation?.lng ?? orderMapModal.customerId?.location?.lng ?? null;
            const fallback =
              orderMapModal.customerId?.pincode === '226001' || orderMapModal.pickupZone?.toLowerCase().includes('hazratganj')
                ? { lat: 26.8467, lng: 80.9462 }
                : orderMapModal.customerId?.pincode === '226010' || orderMapModal.pickupZone?.toLowerCase().includes('gomti')
                  ? { lat: 26.8500, lng: 80.9960 }
                  : { lat: 26.9065, lng: 80.9585 };
            const targetLat = cLat ?? fallback.lat;
            const targetLng = cLng ?? fallback.lng;
            const assignedRiderObj = riders.find((r) => r._id === orderMapModal.assignedRiderId);
            const secondPin = riderCoords
              ? { ...riderCoords, label: 'You' }
              : assignedRiderObj?.liveLocation?.lat && assignedRiderObj?.liveLocation?.lng
                ? {
                    lat: assignedRiderObj.liveLocation.lat,
                    lng: assignedRiderObj.liveLocation.lng,
                    label: assignedRiderObj.name,
                  }
                : null;
            return (
              <div className="space-y-3">
                <div className="text-xs text-ink/70">
                  <strong>{orderMapModal.customerId?.name || 'Customer'}</strong> —{' '}
                  {orderMapModal.customerId?.address || 'Lucknow'}
                </div>
                <InteractiveMap
                  lat={targetLat}
                  lng={targetLng}
                  zoom={cLat ? 16 : 14}
                  heightClass="h-80"
                  interactive={false}
                  secondaryPin={secondPin}
                />
                <div className="text-[11px] text-ink/65">
                  Teal Pin: Customer Location {secondPin ? '| Gold Pin: Rider Live GPS | Black Line: Road Route' : ''}
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {trackRiderModal?.liveLocation?.lat && trackRiderModal?.liveLocation?.lng ? (
        <Modal title={`Live Location: ${trackRiderModal.name}`} onClose={() => setTrackRiderModal(null)}>
          <InteractiveMap
            lat={trackRiderModal.liveLocation.lat}
            lng={trackRiderModal.liveLocation.lng}
            zoom={16}
            heightClass="h-64"
            interactive={false}
          />
          <p className="mt-2 text-xs text-ink/70">
            Coordinates: {trackRiderModal.liveLocation.lat}, {trackRiderModal.liveLocation.lng}
            {trackRiderModal.liveLocation.updatedAt
              ? ` | Updated: ${new Date(trackRiderModal.liveLocation.updatedAt).toLocaleTimeString('en-IN')}`
              : ''}
          </p>
        </Modal>
      ) : null}

      {showAddModal ? (
        <Modal title="Add Delivery Partner" onClose={() => setShowAddModal(false)}>
          <form onSubmit={(e) => void handleAddRider(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Partner Name &amp; Zone</label>
              <input
                type="text"
                required
                placeholder="e.g. Vikash Singh (Gomti Nagar)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone Number</label>
              <input
                type="tel"
                required
                placeholder="+919839000000"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Email (for Rider App Login)</label>
              <input
                type="email"
                required
                placeholder="vikash.rider@peacockdrycleaning.in"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="btn-primary w-full">
              Save Partner
            </button>
          </form>
        </Modal>
      ) : null}
    </div>
  );

  if (isRiderUser) {
    return (
      <div className="min-h-screen bg-cream text-ink">
        <header className="sticky top-0 z-20 bg-pine px-4 py-3 text-white shadow">
          <div className="mx-auto flex max-w-2xl items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img src={brand.logo} alt={brand.name} className="h-9 w-9 rounded-full object-cover" />
              <div>
                <div className="font-display text-base font-semibold leading-tight">{brand.name} Rider</div>
                <div className="text-xs text-white/80">{user?.name}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadData()}
                className="rounded-full border border-white/30 px-3 py-1 text-xs font-medium"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-full border border-white/30 px-3 py-1 text-xs font-medium"
              >
                Logout
              </button>
            </div>
          </div>
        </header>
        {riderContent}
      </div>
    );
  }

  return riderContent;
}
