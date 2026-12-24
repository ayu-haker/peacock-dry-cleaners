import { formatIstDate, formatIstDateTime } from '../../../lib/datetime';
import { formatPaiseAsInr } from '../../../lib/money';
import { SERVICE_ABBR, laundryAbbr } from '../../../lib/serviceAbbr';
import { brand } from '../../../config/brand';
import type { Order, OrderLine, OrderStore } from '../../../api/orders';
import type { Customer } from '../../../api/customers';

interface BillDocumentProps {
  order: Order;
  customer: Customer;
  store: OrderStore;
  /** Short challan number, {storeCode}-{seq}. */
  challanNo: string;
}

/**
 * Each order line is one physical garment (qty always 1, own barcode tag —
 * AGENTS.md §5), so the bill groups them back by description+price for a
 * readable "Shirt x3" row instead of three identical rows.
 */
interface BilledRow {
  /** Service identifier (DC / SI / PI / WF / WI …), same as the garment tag. */
  abbr: string;
  /** Item name to show. Per-kg keeps the "- N kg @ rate/kg" suffix. */
  name: string;
  /** Qty column: piece count — for per-kg, the number of garments in that wash. */
  qtyLabel: string;
  /** Unit price column (paise): per-piece price, or the per-kg rate. */
  unitPrice: number;
  /** Line total (paise). */
  total: number;
}

/** Garment count per per-kg item id (from the ₹0 tracking garment lines). */
function kgPieceCounts(lines: OrderLine[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    if (line.garmentSeq == null || line.lineTotal > 0 || !line.priceListItemId) continue;
    counts.set(line.priceListItemId, (counts.get(line.priceListItemId) ?? 0) + line.qty);
  }
  return counts;
}

function billedRows(lines: OrderLine[]): BilledRow[] {
  // Only billed lines: priced per-piece garments and per-kg charge lines.
  // Per-kg garments are tracking-only (₹0) and are summarised separately.
  const pieces = kgPieceCounts(lines);
  const groups = new Map<
    string,
    { name: string; service: string | null; qty: number; unitPrice: number; total: number; weightKg: number | null; itemId: string | null; pieceCount: number }
  >();
  for (const line of lines) {
    if (line.lineTotal <= 0) continue;
    // Add-ons are itemised in their own section below Contents, not the garment table.
    if (line.service === 'addon') continue;
    const key = `${line.description}::${line.unitPrice}`;
    const existing = groups.get(key);
    if (existing) {
      existing.qty += line.qty;
      existing.total += line.lineTotal;
    } else {
      groups.set(key, {
        name: line.description,
        service: line.service,
        qty: line.qty,
        unitPrice: line.unitPrice,
        total: line.lineTotal,
        weightKg: line.weightKg ?? null,
        itemId: line.priceListItemId ?? null,
        pieceCount: line.pieceCount && line.pieceCount > 0 ? line.pieceCount : 1,
      });
    }
  }
  return Array.from(groups.values()).map((g) => {
    const perKg = g.weightKg != null && g.weightKg > 0;
    // Same identifier as the garment tag: per-kg by wash item, else by service.
    const abbr = perKg
      ? laundryAbbr(g.name.split(' - ')[0])
      : g.service
        ? (SERVICE_ABBR[g.service] ?? g.service)
        : '';
    // Per-kg Qty = the number of clothes in that wash (not the weight). Price = the
    // per-kg rate. The weight + rate stay in the item name (e.g. "- 2 kg @ ₹149/kg").
    const kgPieces = perKg && g.itemId ? (pieces.get(g.itemId) ?? 0) : null;
    // Per-piece Qty = physical pieces (a "2 Pc Suit" counts as 2, not 1) so the
    // bag is counted right; Price = the per-piece price (set price ÷ pieces).
    return {
      abbr,
      name: g.name,
      qtyLabel: perKg ? String(kgPieces ?? 0) : String(g.qty * g.pieceCount),
      unitPrice: perKg ? Math.round(g.unitPrice / (g.weightKg as number)) : Math.round(g.unitPrice / g.pieceCount),
      total: g.total,
    };
  });
}

/** Total garment count: per-piece garments + per-kg tracking garments (charge lines excluded). */
function totalGarmentQty(lines: OrderLine[]): number {
  return lines.reduce((n, l) => (l.lineType === 'charge' ? n : n + l.qty), 0);
}

/** Total billed weight across per-kg charge lines, or null when the order has no per-kg item. */
function totalWeightKg(lines: OrderLine[]): number | null {
  let kg = 0;
  let has = false;
  for (const l of lines) {
    if (l.weightKg != null && l.weightKg > 0) {
      kg += l.weightKg;
      has = true;
    }
  }
  return has ? Math.round(kg * 100) / 100 : null;
}

interface ContentGroup {
  /** The wash / per-kg item name, e.g. "Wash & Iron". */
  laundry: string;
  /** Its garments, e.g. "5 × Kurti, 2 × Pant". */
  items: string;
}

/** Ordered unique piece names per item (e.g. "Suit" → ["Choli","Lehanga","Dupatta"]), for the bill's small sub-line. */
function componentLabelsByDesc(lines: OrderLine[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const l of lines) {
    if (l.lineType === 'charge' || !l.pieceLabel) continue;
    const arr = map.get(l.description) ?? [];
    if (!arr.includes(l.pieceLabel)) arr.push(l.pieceLabel);
    map.set(l.description, arr);
  }
  return map;
}

interface AddonRow {
  /** The add-on name, e.g. "Stain removal". */
  name: string;
  /** The garment it's for, e.g. "Shirt"; empty = whole order. */
  forItem: string;
  /** Paise. */
  price: number;
}

/** Add-on charge lines (stain/defect/express), for the bill's Add-ons section. */
function addonRows(lines: OrderLine[]): AddonRow[] {
  return lines
    .filter((l) => l.service === 'addon')
    .map((l) => ({ name: l.description, forItem: l.addonForItem ?? '', price: l.lineTotal }));
}

/** Per-kg contents grouped by wash: which clothes went into which laundry. */
function contentsByLaundry(lines: OrderLine[]): ContentGroup[] {
  // Item id → wash name, from the charge lines (strip the "- N kg @ rate" suffix).
  const nameById = new Map<string, string>();
  for (const line of lines) {
    if (line.lineType === 'charge' && line.priceListItemId) {
      nameById.set(line.priceListItemId, line.description.split(' - ')[0]);
    }
  }
  // Item id → (garment type → qty), from the ₹0 tracking garments.
  const byItem = new Map<string, Map<string, number>>();
  const order: string[] = [];
  for (const line of lines) {
    if (line.garmentSeq == null || line.lineTotal > 0 || !line.priceListItemId) continue;
    const id = line.priceListItemId;
    if (!nameById.has(id)) continue;
    if (!byItem.has(id)) {
      byItem.set(id, new Map());
      order.push(id);
    }
    const m = byItem.get(id)!;
    m.set(line.description, (m.get(line.description) ?? 0) + line.qty);
  }
  return order.map((id) => ({
    laundry: nameById.get(id) ?? 'Laundry',
    items: Array.from(byItem.get(id)!.entries())
      .map(([name, qty]) => `${qty} × ${name}`)
      .join(', '),
  }));
}

/**
 * The printable / shareable invoice. Self-contained (white background, own
 * padding) so it renders identically on screen, on the printed page, and when
 * captured to an image for WhatsApp — one source of truth for the bill.
 */
export function BillDocument({ order, customer, store, challanNo }: BillDocumentProps) {
  const balanceDue = order.total - order.amountPaid;
  const hasGst = order.cgst + order.sgst + order.igst > 0;
  const isIntraState = order.igst === 0;
  const compMap = componentLabelsByDesc(order.lines);

  return (
    // Fixed 7.6 cm so it fits an 80 mm thermal roll (the printable area). Compact
    // fonts/padding keep every column inside that width. Bold is a functional
    // choice here (thermal legibility), not brand styling.
    <div className="bill-thermal mx-auto w-[7.6cm] rounded-md bg-white px-2.5 py-3 text-ink ring-1 ring-ink/10 print:rounded-none print:ring-0">
      {/* Branded header: main logo + invoice number up top, store details below.
          The logo art is white (for the coloured navbar); `invert` paints it black
          so it shows on the white bill and prints on a thermal (black-only) printer. */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-ink/15 pb-2">
        <img src={brand.logo} alt={brand.name} className="h-9 w-auto max-w-[60%] shrink-0 object-contain invert" />
        <div className="text-right leading-tight">
          <p className="text-[11px] font-bold text-ink">{hasGst ? 'TAX INVOICE' : 'INVOICE'}</p>
          <p className="text-[8px] text-ink/60">No: {order.orderRef}</p>
          <p className="text-[8px] text-ink/60">{formatIstDate(order.createdAt)}</p>
        </div>
      </div>

      <div className="mb-2 text-center leading-tight">
        <p className="text-[13px] font-bold text-pine">{store.name}</p>
        <p className="text-[8px] text-ink/70">
          {store.address.line1}, {store.address.city}, {store.address.state} {store.address.pincode}
        </p>
        <p className="text-[8px] text-ink/70">Ph: {store.dialCode ?? '+91'} {store.phone}</p>
        {store.gstin ? <p className="text-[8px] text-ink/70">GSTIN: {store.gstin}</p> : null}
      </div>

      <div className="mb-2 border-t border-ink/15 pt-2 text-[9px] leading-snug">
        <div className="flex justify-between">
          <span>
            <span className="text-ink/60">Challan No.:</span> <span className="font-semibold">{challanNo}</span>
          </span>
          <span className="text-ink/60">{store.code}</span>
        </div>
        <p>
          <span className="text-ink/60">Order:</span> {order.orderRef}
        </p>
        <p>
          <span className="text-ink/60">Date:</span> {formatIstDateTime(order.createdAt)}
        </p>
        {order.expectedReadyAt ? (
          <p>
            <span className="text-ink/60">Delivery:</span> {formatIstDate(order.expectedReadyAt)}
          </p>
        ) : null}
        <p>
          <span className="text-ink/60">Customer:</span> {customer.name}
        </p>
        <p>
          <span className="text-ink/60">Mobile:</span>{' '}
          {customer.phone ? `${customer.dialCode ?? '+91'} ${customer.phone}` : '—'}
        </p>
        {customer.address ? (
          <p>
            <span className="text-ink/60">Address:</span> {customer.address}
            {customer.city ? `, ${customer.city}` : ''}
          </p>
        ) : null}
      </div>

      <table className="mb-2 w-full border-collapse text-left text-[8.5px] leading-tight">
        <thead>
          <tr className="border-b border-ink/15 text-ink/60">
            <th className="py-1 pr-1 font-semibold">Item</th>
            <th className="py-1 px-1 text-right font-semibold">Qty</th>
            <th className="py-1 px-1 text-right font-semibold">Price</th>
            <th className="py-1 pl-1 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {billedRows(order.lines).map((row, i) => {
            const components = compMap.get(row.name);
            return (
            <tr key={`${row.name}-${row.unitPrice}-${i}`} className="border-b border-ink/5 align-top">
              <td className="py-1 pr-1 text-ink">
                {row.abbr ? <span className="mr-1 font-bold text-pine">{row.abbr}</span> : null}
                {row.name}
                {components && components.length > 0 ? (
                  <span className="block text-[7px] leading-tight text-ink/50">{components.join(', ')}</span>
                ) : null}
              </td>
              <td className="py-1 px-1 text-right text-ink/80 whitespace-nowrap">{row.qtyLabel}</td>
              <td className="py-1 px-1 text-right text-ink/80 whitespace-nowrap">{formatPaiseAsInr(row.unitPrice)}</td>
              <td className="py-1 pl-1 text-right font-medium text-ink whitespace-nowrap">{formatPaiseAsInr(row.total)}</td>
            </tr>
            );
          })}
        </tbody>
      </table>

      {(() => {
        const w = totalWeightKg(order.lines);
        return (
          <div className="mb-2 flex justify-between border-b border-ink/15 pb-2 text-[9px] font-semibold text-ink">
            <span>Total Qty: {totalGarmentQty(order.lines)}</span>
            <span>Weight: {w != null ? `${w} kg` : 'NA'}</span>
          </div>
        );
      })()}

      {(() => {
        const groups = contentsByLaundry(order.lines);
        return groups.length > 0 ? (
          <div className="mb-2 text-[8px] leading-snug text-ink/60">
            <span className="text-ink/50">Contents</span>
            {groups.map((g) => (
              <p key={g.laundry}>
                <span className="font-semibold text-ink/70">{g.laundry}:</span> {g.items}
              </p>
            ))}
          </div>
        ) : null;
      })()}

      {(() => {
        const rows = addonRows(order.lines);
        return rows.length > 0 ? (
          <div className="mb-2 border-t border-ink/15 pt-2 text-[8.5px] leading-snug">
            <span className="text-[8px] text-ink/50">Add-ons</span>
            {rows.map((r, i) => (
              <div key={`${r.name}-${i}`} className="flex justify-between">
                <span className="text-ink/80">
                  {r.forItem ? <span className="font-semibold text-ink/70">{r.forItem}: </span> : null}
                  {r.name}
                </span>
                <span className="font-medium text-ink whitespace-nowrap">{formatPaiseAsInr(r.price)}</span>
              </div>
            ))}
          </div>
        ) : null;
      })()}

      <div className="space-y-0.5 border-t border-ink/15 pt-2 text-[9px]">
        {order.discount ? (
          <>
            <div className="flex justify-between text-ink/70">
              <span>Subtotal</span>
              <span>{formatPaiseAsInr(order.subtotal ?? order.taxableValue + order.discount)}</span>
            </div>
            <div className="flex justify-between text-pine">
              <span>Discount{order.discountPct ? ` (${order.discountPct}%)` : ''}</span>
              <span>− {formatPaiseAsInr(order.discount)}</span>
            </div>
          </>
        ) : null}
        {hasGst ? (
          <div className="flex justify-between text-ink/70">
            <span>Taxable value</span>
            <span>{formatPaiseAsInr(order.taxableValue)}</span>
          </div>
        ) : null}
        {hasGst && isIntraState ? (
          <>
            <div className="flex justify-between text-ink/70">
              <span>CGST</span>
              <span>{formatPaiseAsInr(order.cgst)}</span>
            </div>
            <div className="flex justify-between text-ink/70">
              <span>SGST</span>
              <span>{formatPaiseAsInr(order.sgst)}</span>
            </div>
          </>
        ) : hasGst ? (
          <div className="flex justify-between text-ink/70">
            <span>IGST</span>
            <span>{formatPaiseAsInr(order.igst)}</span>
          </div>
        ) : null}
        <div className="flex justify-between text-ink/70">
          <span>Round off</span>
          <span>{formatPaiseAsInr(order.roundOff)}</span>
        </div>
        <div className="flex justify-between border-t border-ink/15 pt-1 text-[11px] font-bold text-pine">
          <span>Total</span>
          <span>{formatPaiseAsInr(order.total)}</span>
        </div>
        <div className="flex justify-between text-ink/70">
          <span>Paid</span>
          <span>{formatPaiseAsInr(order.amountPaid)}</span>
        </div>
        <div className="flex justify-between font-semibold text-ink">
          <span>Balance due</span>
          <span>{formatPaiseAsInr(balanceDue)}</span>
        </div>
      </div>

      {order.notes ? <p className="mt-2 text-[8px] leading-snug text-ink/60">Note: {order.notes}</p> : null}
    </div>
  );
}
