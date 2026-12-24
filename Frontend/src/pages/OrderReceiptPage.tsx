import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card } from '../components/Card';
import { Tabs } from '../components/Tabs';
import { BarcodeTag } from '../features/orders/components/BarcodeTag';
import { BillDocument } from '../features/orders/components/BillDocument';
import { StageTracker } from '../components/StageTracker';
import { StatusControl } from '../features/orders/components/StatusControl';
import { CorrectStatusControl } from '../features/orders/components/CorrectStatusControl';
import { GarmentConditionPanel } from '../features/orders/components/GarmentConditionPanel';
import { PaymentBox } from '../features/orders/components/PaymentBox';
import { useAuth } from '../hooks/useAuth';
import { can } from '../lib/permissions';
import { ORDER_STATUS_LABELS } from '../lib/constants';
import { SERVICE_ABBR, laundryAbbr } from '../lib/serviceAbbr';
import { formatPaiseAsInr } from '../lib/money';
import * as ordersApi from '../api/orders';
import type { Order, OrderStore } from '../api/orders';
import type { Customer } from '../api/customers';
import type { OrderLine } from '../api/orders';

type ViewMode = 'bill' | 'tags';

const TOTAL_GARMENTS = (lines: OrderLine[]) => lines.filter((l) => l.garmentSeq !== null).length;

/** Map each per-kg item id → its tag abbreviation, read off the charge lines. */
function perKgAbbrByItem(lines: OrderLine[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const l of lines) {
    if (l.lineType === 'charge' && l.weightKg != null && l.priceListItemId) {
      map.set(l.priceListItemId, laundryAbbr(l.description.split(' - ')[0]));
    }
  }
  return map;
}

/** dd-mm-yyyy in IST (the format the customer message uses). */
function ddmmyyyyIst(iso: string | Date): string {
  const ist = new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${ist.getUTCFullYear()}`;
}

/** Paise → plain rupees for the message, e.g. 49800 → "498". */
function rupees(paise: number): string {
  return (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export default function OrderReceiptPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  // Users without view_money manage the order (status, tags, condition) but never
  // see amounts — hide the bill, payment card and WhatsApp (which quotes the due).
  const showMoney = can(user, 'view_money');
  const [data, setData] = useState<{ order: Order; customer: Customer; store: OrderStore; billToken: string } | null>(
    null,
  );
  const [view, setView] = useState<ViewMode>(showMoney ? 'bill' : 'tags');
  const [printing, setPrinting] = useState(false);

  const reload = useCallback(async () => {
    if (!orderId) return;
    setData(await ordersApi.getOrder(orderId));
  }, [orderId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!data) {
    return <p className="py-10 text-center text-sm text-ink/50">Loading…</p>;
  }

  const { order, customer, store, billToken } = data;
  const balanceDue = order.total - order.amountPaid;
  // Payment is always collected at the store counter, never by HQ. Status is
  // now split: both sides act, each only on their own steps (StatusControl is
  // role-aware), so it's no longer blanket read-only for HQ.
  const paymentReadOnly = user?.role === 'super_admin' || !can(user, 'view_money');
  const canCorrect = user?.role === 'store_manager' || user?.role === 'super_admin';
  const garmentLines = order.lines.filter((l) => l.garmentSeq != null);
  // Short challan number — same for every garment of this order.
  const challanNo = `${store.code}-${order.seq}`;
  const kgAbbr = perKgAbbrByItem(order.lines);
  // Add-ons tagged to a specific garment (by its display name) → show on that
  // garment's barcode tag so the plant sees the extra work it needs.
  const addonsByGarment = new Map<string, string[]>();
  for (const l of order.lines) {
    if (l.service === 'addon' && l.addonForItem) {
      addonsByGarment.set(l.addonForItem, [...(addonsByGarment.get(l.addonForItem) ?? []), l.description]);
    }
  }

  async function handlePrint() {
    if (view === 'tags' && orderId) {
      setPrinting(true);
      try {
        await ordersApi.printLabels(orderId);
      } finally {
        setPrinting(false);
      }
    }
    window.print();
  }

  function handleWhatsApp() {
    // A plain text message with a link to the public bill page — no file attach.
    const billUrl = `${window.location.origin}/bill/${order._id}?t=${billToken}`;
    const readyOn = order.expectedReadyAt ? ddmmyyyyIst(order.expectedReadyAt) : '—';
    const message =
      `Dear ${customer.name}, Thank you for placing an order. ` +
      `Your order no ${challanNo}. ` +
      `Total due amount is Rs. ${rupees(balanceDue)}. ` +
      `The order is expected to be ready on ${readyOn}. Cheers!\n` +
      `click here to check invoice ${billUrl}`;
    // Full international number for wa.me: country dial code + national digits.
    // If the stored number already carries the code (legacy data), don't double it.
    const dial = (customer.dialCode || '+91').replace(/\D/g, '');
    const digits = (customer.phone || '').replace(/\D/g, '');
    const phone = digits.length > 10 && digits.startsWith(dial) ? digits : `${dial}${digits}`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noreferrer');
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl">Order confirmed</h1>
            {order.status === 'BOOKED' ? (
              <button
                type="button"
                onClick={() => navigate(`/orders/${order._id}/edit`)}
                className="text-sm font-medium text-pine hover:underline"
              >
                Edit · {order.revisionCount ?? 0} revision{(order.revisionCount ?? 0) === 1 ? '' : 's'}
              </button>
            ) : (
              <span className="text-xs text-ink/50">Editing locked — sent to HQ</span>
            )}
          </div>
          <p className="text-sm text-ink/60">{order.orderRef}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            options={
              showMoney
                ? [
                    { value: 'bill', label: 'Bill' },
                    { value: 'tags', label: 'Tags (barcode)' },
                  ]
                : [{ value: 'tags', label: 'Tags (barcode)' }]
            }
            value={view}
            onChange={setView}
          />
          {showMoney ? (
            <button
              type="button"
              onClick={handleWhatsApp}
              className="rounded-md bg-pine px-3.5 py-1.5 text-sm font-medium text-cream hover:opacity-90"
              title="Open WhatsApp with the bill link for the customer"
            >
              WhatsApp
            </button>
          ) : null}
          <button type="button" onClick={() => void handlePrint()} disabled={printing} className="btn-primary">
            {printing ? 'Preparing…' : 'Print'}
          </button>
        </div>
      </div>

      {/* Operational panel. Hidden on the printed bill, and read-only for HQ —
          advancing status and taking payment belong to the store. */}
      <div className="mb-6 grid grid-cols-1 gap-4 print:hidden lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-display text-base font-medium text-ink">Order status</h2>
          <div className="mb-4 overflow-x-auto">
            <StageTracker status={order.status} />
          </div>
          <StatusControl
            orderId={order._id}
            status={order.status}
            variant="buttons"
            expectedCount={garmentLines.length}
            onChanged={() => void reload()}
          />
          {canCorrect ? (
            <CorrectStatusControl orderId={order._id} status={order.status} onChanged={() => void reload()} />
          ) : null}
          {order.statusHistory?.some((h) => h.note) ? (
            <ul className="mt-3 space-y-1 border-t border-ink/10 pt-2 text-xs text-ink/60">
              {order.statusHistory
                .filter((h) => h.note)
                .map((h, i) => (
                  <li key={i}>
                    <span className="text-ink/80">{ORDER_STATUS_LABELS[h.status]}:</span> {h.note}
                  </li>
                ))}
            </ul>
          ) : null}
        </Card>

        {showMoney ? (
        <Card>
          <h2 className="mb-3 font-display text-base font-medium text-ink">Payment</h2>
          <div className="mb-3 space-y-1 text-sm">
            <div className="flex justify-between text-ink/70">
              <span>Total</span>
              <span>{formatPaiseAsInr(order.total)}</span>
            </div>
            <div className="flex justify-between text-ink/70">
              <span>Paid</span>
              <span>{formatPaiseAsInr(order.amountPaid)}</span>
            </div>
            <div className="flex justify-between font-medium text-ink">
              <span>Balance due</span>
              <span>{formatPaiseAsInr(balanceDue)}</span>
            </div>
          </div>
          {balanceDue <= 0 ? (
            <p className="text-sm font-medium text-pine">Fully paid ✓</p>
          ) : paymentReadOnly ? (
            <p className="text-sm text-ink/50">Collected at the store.</p>
          ) : (
            <PaymentBox
              orderId={order._id}
              balanceDue={balanceDue}
              walletBalance={customer.walletBalance ?? 0}
              onCollected={() => void reload()}
            />
          )}
          {customer.walletBalance ? (
            <p className="mt-3 border-t border-ink/10 pt-2 text-xs text-ink/60">
              Wallet balance: <span className="font-medium text-ink">{formatPaiseAsInr(customer.walletBalance)}</span>
            </p>
          ) : null}
        </Card>
        ) : null}
      </div>

      {/* Missing / damaged handshake — flag any piece that didn't come back clean. */}
      <div className="mb-6 print:hidden">
        <GarmentConditionPanel orderId={order._id} garments={garmentLines} onChanged={() => void reload()} />
      </div>

      {view === 'bill' ? (
        <div className="mx-auto max-w-xl">
          <BillDocument order={order} customer={customer} store={store} challanNo={challanNo} />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 print:block">
          {order.lines
            .filter((line) => line.garmentSeq !== null)
            .map((line) => (
              <BarcodeTag
                key={line._id}
                storeName={store.name}
                pickupDate={order.createdAt}
                deliveryDate={order.expectedReadyAt ?? undefined}
                barcodeValue={line.barcodeValue ?? order.orderRef}
                serviceAbbr={
                  (line.priceListItemId && kgAbbr.get(line.priceListItemId)) ||
                  (line.service ? (SERVICE_ABBR[line.service] ?? line.service) : '—')
                }
                itemName={line.pieceLabel ? `${line.description} · ${line.pieceLabel}` : line.description}
                position={line.garmentSeq ?? 0}
                total={TOTAL_GARMENTS(order.lines)}
                challanNo={challanNo}
                customerName={customer.name}
                addons={addonsByGarment.get(line.description) ?? []}
              />
            ))}
        </div>
      )}
    </div>
  );
}
