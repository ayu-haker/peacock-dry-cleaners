import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../api/axios';
import { brand } from '../config/brand';
import { Card } from '../components/Card';
import { Modal } from '../components/Modal';
import { InteractiveMap } from '../components/InteractiveMap';

interface CustomerProfile {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  address: string | null;
  city: string | null;
  pincode: string | null;
  walletBalance: number;
  location?: { lat: number | null; lng: number | null; accuracy?: number | null };
}

interface PriceCategory {
  _id: string;
  name: string;
}

interface PriceItem {
  _id: string;
  categoryId: string;
  name: string;
  unit: string;
  rate: number;
}

interface CustomerOrder {
  _id: string;
  orderRef: string;
  status: string;
  riderStatus?: string;
  total: number;
  paymentStatus: string;
  expectedReadyAt: string | null;
  notes: string | null;
  createdAt: string;
  billToken: string;
  whatsappMessage?: string;
  whatsappUrl?: string;
  upiTransactionRef?: string | null;
  pickupLocation?: { lat: number | null; lng: number | null };
  assignedRider?: {
    name: string;
    phone: string;
    liveLocation?: { lat: number | null; lng: number | null; updatedAt?: string | null } | null;
  } | null;
}

const SLOTS = [
  'Morning (8:00 AM - 11:00 AM)',
  'Afternoon (12:00 PM - 3:00 PM)',
  'Evening (4:00 PM - 7:00 PM)',
  'Night Express (7:00 PM - 9:00 PM)',
];

const POCKET_CENTERS: Record<string, { lat: number; lng: number }> = {
  'Kursi Road / Tedhi Pulia': { lat: 26.9065, lng: 80.9585 },
  'Gomti Nagar': { lat: 26.8500, lng: 80.9960 },
  Hazratganj: { lat: 26.8467, lng: 80.9462 },
};

export default function CustomerPortalPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'book' | 'rates' | 'orders'>('book');
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const [categories, setCategories] = useState<PriceCategory[]>([]);
  const [items, setItems] = useState<PriceItem[]>([]);
  const [activeCat, setActiveCat] = useState('all');
  const [rateSearch, setRateSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [upiConfig, setUpiConfig] = useState<{ upiId: string; upiPayeeName: string; helplinePhone: string }>({
    upiId: 'namastelondonts4@okaxis',
    upiPayeeName: 'Peacock Dry Cleaners',
    helplinePhone: '7234081371',
  });
  const [payOrder, setPayOrder] = useState<CustomerOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [utrInput, setUtrInput] = useState('');
  const [utrMsg, setUtrMsg] = useState<string | null>(null);

  // Booking form
  const [pocket, setPocket] = useState('Kursi Road / Tedhi Pulia');
  const [pickupDate, setPickupDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pickupSlot, setPickupSlot] = useState(SLOTS[0]);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number | null }>({
    lat: 26.9065,
    lng: 80.9585,
    accuracy: null,
  });
  const [hasCustomPin, setHasCustomPin] = useState(false);
  const [gpsText, setGpsText] = useState<string>('Drag the pin or tap on the map to set your exact doorstep.');
  const [bookingMsg, setBookingMsg] = useState<string | null>(null);
  const [bookedOrder, setBookedOrder] = useState<CustomerOrder | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function captureGps() {
    if (!navigator.geolocation) {
      setGpsText('Location access is not supported on this browser.');
      return;
    }
    setGpsText('Detecting your current GPS location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        };
        setGps(coords);
        setHasCustomPin(true);
        setGpsText(`GPS locked (${coords.lat}, ${coords.lng}, accuracy +/- ${coords.accuracy}m).`);
      },
      () => {
        setGpsText('Location permission denied. Tap or drag the pin on the map manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function loadAll() {
    try {
      const meRes = await api.get('/customer-portal/me');
      const cust: CustomerProfile = meRes.data.data.customer;
      setCustomer(cust);
      setAddress(cust.address || '');
      if (cust.pincode === '226001' || cust.address?.toLowerCase().includes('hazratganj')) {
        setPocket('Hazratganj');
        if (!cust.location?.lat) {
          setGps({ lat: 26.8467, lng: 80.9462, accuracy: null });
        }
      } else if (cust.pincode === '226010' || cust.address?.toLowerCase().includes('gomti')) {
        setPocket('Gomti Nagar');
        if (!cust.location?.lat) {
          setGps({ lat: 26.8500, lng: 80.9960, accuracy: null });
        }
      }
      if (cust.location?.lat && cust.location?.lng) {
        setGps({
          lat: cust.location.lat,
          lng: cust.location.lng,
          accuracy: cust.location.accuracy ?? null,
        });
        setHasCustomPin(true);
      }

      const [plRes, ordRes, upiRes] = await Promise.all([
        api.get('/customer-portal/pricelist'),
        api.get('/customer-portal/orders'),
        api.get('/customer-portal/upi-config').catch(() => null),
      ]);
      setCategories(plRes.data.data.categories || []);
      setItems(plRes.data.data.items || []);
      setOrders(ordRes.data.data.orders || []);
      if (upiRes?.data?.data) {
        setUpiConfig(upiRes.data.data);
      }
    } catch {
      navigate('/login', { replace: true });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (tab !== 'orders') return;
    const timer = setInterval(() => {
      void api.get('/customer-portal/orders').then((res) => {
        setOrders(res.data.data.orders || []);
      }).catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [tab]);

  async function handleLogout() {
    await api.post('/customer-portal/logout');
    navigate('/login', { replace: true });
  }

  function handleSelectPocket(p: string) {
    setPocket(p);
    if (!hasCustomPin && POCKET_CENTERS[p]) {
      setGps({ ...POCKET_CENTERS[p], accuracy: null });
    }
  }

  function buildUpiUri(ord: CustomerOrder): string {
    const amountRs = Math.max(1, Math.round((ord.total || 0) / 100));
    const params = new URLSearchParams({
      pa: upiConfig.upiId,
      pn: upiConfig.upiPayeeName,
      am: ord.total > 0 ? String(amountRs) : '',
      cu: 'INR',
      tn: `Order ${ord.orderRef}`,
    });
    if (ord.total <= 0) params.delete('am');
    return `upi://pay?${params.toString()}`;
  }

  async function openPayModal(ord: CustomerOrder) {
    setPayOrder(ord);
    setUtrInput(ord.upiTransactionRef || '');
    setUtrMsg(null);
    const uri = buildUpiUri(ord);
    const dataUrl = await QRCode.toDataURL(uri, { width: 220, margin: 1 });
    setQrDataUrl(dataUrl);
  }

  async function handleSubmitUtr(e: FormEvent) {
    e.preventDefault();
    if (!payOrder) return;
    setUtrMsg(null);
    try {
      const res = await api.post(`/customer-portal/orders/${payOrder._id}/upi-utr`, { utr: utrInput });
      const updatedRef = res.data.data.order.upiTransactionRef as string;
      setOrders((prev) =>
        prev.map((o) => (o._id === payOrder._id ? { ...o, upiTransactionRef: updatedRef } : o)),
      );
      setUtrMsg(`UTR ${updatedRef} recorded. Store will verify and confirm shortly.`);
    } catch {
      setUtrMsg('Please enter a valid UTR / Reference number (min 6 characters).');
    }
  }

  async function handleBookPickup(e: FormEvent) {
    e.preventDefault();
    setBookingMsg(null);
    setBookedOrder(null);
    setSubmitting(true);
    try {
      const itemsPayload = Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, qty]) => ({ itemId, qty }));
      const res = await api.post('/customer-portal/orders', {
        pocket,
        pickupDate,
        pickupSlot,
        address,
        notes,
        location: gps,
        items: itemsPayload,
      });
      const created: CustomerOrder = res.data.data.order;
      setOrders((prev) => [created, ...prev]);
      setBookedOrder(created);
      setBookingMsg(`Pickup booked. Order ${created.orderRef} confirmed for ${pocket} (${pickupSlot}).`);
      setNotes('');
      setCart({});
    } catch {
      setBookingMsg('Failed to book pickup. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-cream text-ink">Loading...</div>;
  }

  const filteredItems = items.filter((item) => {
    const matchCat = activeCat === 'all' || item.categoryId === activeCat;
    const matchSearch = !rateSearch.trim() || item.name.toLowerCase().includes(rateSearch.trim().toLowerCase());
    return matchCat && matchSearch;
  });

  function updateCart(itemId: string, delta: number) {
    setCart((prev) => {
      const next = Math.max(0, (prev[itemId] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  }

  const cartEntries = Object.entries(cart)
    .map(([id, qty]) => {
      const item = items.find((i) => i._id === id);
      return item ? { item, qty } : null;
    })
    .filter((entry): entry is { item: PriceItem; qty: number } => Boolean(entry));

  const cartCount = cartEntries.reduce((sum, e) => sum + e.qty, 0);
  const cartTotalPaise = cartEntries.reduce((sum, e) => sum + e.item.rate * e.qty, 0);

  function proceedFromRateCard() {
    if (cartEntries.length > 0) {
      const summary = cartEntries.map((e) => `${e.qty}x ${e.item.name}`).join(', ');
      setNotes(`${summary} (Est. Rs ${Math.round(cartTotalPaise / 100)})`);
    }
    setTab('book');
  }

  return (
    <div className="min-h-screen bg-cream pb-20 text-ink">
      <header className="sticky top-0 z-20 bg-pine px-4 py-3 text-white shadow">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src={brand.logo} alt={brand.name} className="h-9 w-9 rounded-full object-cover" />
            <div>
              <div className="font-display text-base font-semibold leading-tight">{brand.name}</div>
              <div className="text-xs text-white/80">
                {customer?.name} | {customer?.phone}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-full border border-white/30 px-3 py-1 text-xs font-medium hover:bg-white/10"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        <div className="rounded-xl border border-pine/20 bg-pine/10 px-4 py-3 text-xs text-ink">
          <strong className="text-pine">Service Areas:</strong> Kursi Road (Tedhi Pulia / Jankipuram), Gomti Nagar &amp; Hazratganj, Lucknow |{' '}
          <strong>48-72 Hour Delivery</strong> | Helpline: <strong>7234081371</strong>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-white p-1.5 shadow-sm">
          <button
            type="button"
            onClick={() => setTab('book')}
            className={`rounded-lg py-2 text-xs font-semibold sm:text-sm ${
              tab === 'book' ? 'bg-pine text-white' : 'text-ink/70 hover:text-ink'
            }`}
          >
            Book Pickup
          </button>
          <button
            type="button"
            onClick={() => setTab('rates')}
            className={`rounded-lg py-2 text-xs font-semibold sm:text-sm ${
              tab === 'rates' ? 'bg-pine text-white' : 'text-ink/70 hover:text-ink'
            }`}
          >
            Rate Card ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-lg py-2 text-xs font-semibold sm:text-sm ${
              tab === 'orders' ? 'bg-pine text-white' : 'text-ink/70 hover:text-ink'
            }`}
          >
            My Orders ({orders.length})
          </button>
        </div>

        {tab === 'book' ? (
          <Card>
            <h2 className="mb-3 font-display text-lg font-semibold">Schedule Doorstep Pickup</h2>
            {bookingMsg ? (
              <div className="mb-4 space-y-2 rounded-lg border border-pine/25 bg-pine/10 p-3 text-sm text-pine">
                <div className="font-semibold">{bookingMsg}</div>
                {bookedOrder?.whatsappUrl ? (
                  <div className="flex flex-wrap gap-2">
                    {bookedOrder.total > 0 ? (
                      <button
                        type="button"
                        onClick={() => void openPayModal(bookedOrder)}
                        className="rounded-lg bg-marigold px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Pay Rs {Math.round(bookedOrder.total / 100)} via UPI
                      </button>
                    ) : null}
                    <a
                      href={bookedOrder.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-pine px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Send Confirmation on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        if (bookedOrder.whatsappMessage) {
                          void navigator.clipboard?.writeText(bookedOrder.whatsappMessage);
                        }
                      }}
                      className="rounded-lg border border-pine/30 bg-white px-3 py-1.5 text-xs font-semibold text-pine"
                    >
                      Copy WhatsApp Message
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <form onSubmit={(e) => void handleBookPickup(e)} className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  { name: 'Kursi Road / Tedhi Pulia', pin: 'PIN 226021 / 226022 (HQ)' },
                  { name: 'Gomti Nagar', pin: 'PIN 226010 / 226016' },
                  { name: 'Hazratganj', pin: 'PIN 226001 / 226006' },
                ].map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectPocket(p.name)}
                    className={`rounded-lg border-2 p-3 text-left text-sm font-semibold ${
                      pocket === p.name ? 'border-pine bg-pine/5 text-pine' : 'border-ink/10 text-ink/70'
                    }`}
                  >
                    {p.name}
                    <div className="text-xs font-normal text-ink/60">{p.pin}</div>
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink/70">Pickup Date</label>
                  <input
                    type="date"
                    required
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                    className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink/70">Time Slot</label>
                  <select
                    value={pickupSlot}
                    onChange={(e) => setPickupSlot(e.target.value)}
                    className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
                  >
                    {SLOTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-ink/70">Pin Exact Pickup Location on Map</label>
                  <button
                    type="button"
                    onClick={captureGps}
                    className="rounded-lg border border-pine/40 bg-pine/5 px-3 py-1 text-xs font-semibold text-pine hover:bg-pine/10"
                  >
                    Use My Current GPS
                  </button>
                </div>
                <InteractiveMap
                  lat={gps.lat}
                  lng={gps.lng}
                  zoom={hasCustomPin ? 16 : 14}
                  heightClass="h-56"
                  interactive
                  onChange={(lat, lng) => {
                    setGps({ lat, lng, accuracy: null });
                    setHasCustomPin(true);
                    setGpsText(`Pin set at ${lat}, ${lng}`);
                  }}
                />
                <p className="mt-1 text-xs text-ink/65">{gpsText}</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink/70">House / Flat No. &amp; Landmark</label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House/Flat no., Sector, Landmark"
                  className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink/70">Clothes / Instructions</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. 5 shirts, 2 trousers, 1 silk saree"
                  className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
                />
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? 'Booking...' : 'Confirm Pickup Slot'}
              </button>
            </form>
          </Card>
        ) : null}

        {tab === 'rates' ? (
          <Card>
            <h2 className="mb-3 font-display text-lg font-semibold">Peacock Dry Cleaning Rate Card</h2>
            <input
              type="search"
              placeholder="Search shirt, saree, suit, blanket..."
              value={rateSearch}
              onChange={(e) => setRateSearch(e.target.value)}
              className="mb-3 w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
            />
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCat('all')}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                  activeCat === 'all' ? 'bg-pine text-white' : 'bg-ink/5 text-ink/70'
                }`}
              >
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c._id}
                  type="button"
                  onClick={() => setActiveCat(c._id)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                    activeCat === c._id ? 'bg-pine text-white' : 'bg-ink/5 text-ink/70'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className="divide-y divide-ink/10">
              {filteredItems.slice(0, 60).map((item) => {
                const qty = cart[item._id] || 0;
                return (
                  <div key={item._id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-ink">{item.name}</div>
                      <div className="text-xs text-ink/60">
                        Rs {(item.rate / 100).toFixed(0)} / {item.unit}
                      </div>
                    </div>
                    <div className="inline-flex items-center overflow-hidden rounded-lg border border-pine/30 bg-cream">
                      <button
                        type="button"
                        onClick={() => updateCart(item._id, -1)}
                        className="h-8 w-8 text-base font-bold text-pine hover:bg-pine/10"
                        aria-label={`Remove ${item.name}`}
                      >
                        -
                      </button>
                      <span className="min-w-[24px] text-center text-xs font-bold text-ink">{qty}</span>
                      <button
                        type="button"
                        onClick={() => updateCart(item._id, 1)}
                        className="h-8 w-8 text-base font-bold text-pine hover:bg-pine/10"
                        aria-label={`Add ${item.name}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {cartCount > 0 ? (
              <div className="sticky bottom-3 mt-4 flex items-center justify-between gap-3 rounded-xl bg-pine px-4 py-3 text-white shadow-lg">
                <div>
                  <div className="text-sm font-bold">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'} | Est. Rs {(cartTotalPaise / 100).toFixed(0)}
                  </div>
                  <div className="text-[11px] text-white/80">Ready for pickup booking</div>
                </div>
                <button
                  type="button"
                  onClick={proceedFromRateCard}
                  className="rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-pine shadow-sm hover:bg-cream"
                >
                  Book Pickup
                </button>
              </div>
            ) : null}
          </Card>
        ) : null}

        {tab === 'orders' ? (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <Card>
                <p className="text-sm text-ink/70">No orders yet. Book your first pickup from the Book Pickup tab.</p>
              </Card>
            ) : (
              orders.map((ord) => {
                const pickupLat = ord.pickupLocation?.lat ?? gps.lat;
                const pickupLng = ord.pickupLocation?.lng ?? gps.lng;
                const riderLive =
                  ord.assignedRider?.liveLocation?.lat && ord.assignedRider?.liveLocation?.lng
                    ? {
                        lat: ord.assignedRider.liveLocation.lat,
                        lng: ord.assignedRider.liveLocation.lng,
                        label: ord.assignedRider.name,
                      }
                    : null;
                return (
                  <Card key={ord._id}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display font-semibold text-ink">{ord.orderRef}</div>
                        <div className="text-xs text-ink/60">
                          Status: <strong className="uppercase text-pine">{ord.status.replace(/_/g, ' ')}</strong>
                          {ord.expectedReadyAt
                            ? ` | Ready by ${new Date(ord.expectedReadyAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                            : ''}
                        </div>
                        {ord.assignedRider ? (
                          <div className="mt-1 text-xs font-medium text-ink">
                            Delivery Executive: <strong>{ord.assignedRider.name}</strong> (
                            <a href={`tel:${ord.assignedRider.phone}`} className="text-pine underline">
                              {ord.assignedRider.phone}
                            </a>
                            ) | {ord.riderStatus?.replace(/_/g, ' ')}
                          </div>
                        ) : null}
                        {ord.notes ? <div className="mt-1 text-xs text-ink/70">{ord.notes}</div> : null}
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-ink">Rs {(ord.total / 100).toFixed(0)}</div>
                        <div className="mt-1 flex flex-col items-end gap-1">
                          {ord.paymentStatus !== 'paid' ? (
                            <button
                              type="button"
                              onClick={() => void openPayModal(ord)}
                              className="rounded bg-pine px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Pay via UPI
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-700">Paid</span>
                          )}
                          {ord.upiTransactionRef ? (
                            <span className="text-[11px] text-ink/65">UTR: {ord.upiTransactionRef}</span>
                          ) : null}
                          <Link
                            to={`/bill/${ord._id}?token=${encodeURIComponent(ord.billToken)}`}
                            className="text-xs font-medium text-pine underline"
                          >
                            View Bill
                          </Link>
                          {ord.whatsappUrl ? (
                            <a
                              href={ord.whatsappUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium text-marigold underline"
                            >
                              WhatsApp Bill
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {riderLive ? (
                      <div className="mt-3 space-y-1.5 border-t border-ink/10 pt-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-pine">
                            Live Delivery Executive Location (Gold Pin)
                          </span>
                          {ord.assignedRider?.liveLocation?.updatedAt ? (
                            <span className="text-ink/60">
                              Updated {new Date(ord.assignedRider.liveLocation.updatedAt).toLocaleTimeString('en-IN')}
                            </span>
                          ) : null}
                        </div>
                        <InteractiveMap
                          lat={pickupLat}
                          lng={pickupLng}
                          zoom={15}
                          heightClass="h-44"
                          interactive={false}
                          secondaryPin={riderLive}
                        />
                      </div>
                    ) : null}
                  </Card>
                );
              })
            )}
          </div>
        ) : null}
      </main>

      {payOrder ? (
        <Modal title={`UPI Payment - ${payOrder.orderRef}`} onClose={() => setPayOrder(null)}>
          <div className="space-y-4 text-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="UPI QR Code"
                className="mx-auto h-48 w-48 rounded-xl border border-ink/15 bg-white p-2"
              />
            ) : null}

            <div className="rounded-lg bg-cream p-3 text-sm">
              <div className="font-semibold text-ink">
                {payOrder.total > 0 ? `Amount: Rs ${Math.round(payOrder.total / 100)}` : 'Payable after garment count'}
              </div>
              <div className="mt-1 text-xs text-ink/70">
                UPI ID: <strong className="text-pine">{upiConfig.upiId}</strong>
              </div>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(upiConfig.upiId)}
                className="mt-1.5 text-xs font-semibold text-pine underline"
              >
                Copy UPI ID
              </button>
            </div>

            <a href={buildUpiUri(payOrder)} className="btn-primary block w-full text-center text-sm">
              Open UPI App (GPay / PhonePe / Paytm)
            </a>

            <form onSubmit={(e) => void handleSubmitUtr(e)} className="space-y-2 border-t border-ink/10 pt-3 text-left">
              <label className="block text-xs font-medium text-ink/75">
                Already paid? Enter 12-digit UPI UTR / Reference No.
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="e.g. 435912345678"
                  className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm"
                />
                <button type="submit" className="btn-primary shrink-0 text-xs">
                  Save UTR
                </button>
              </div>
              {utrMsg ? <p className="text-xs font-medium text-pine">{utrMsg}</p> : null}
            </form>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
