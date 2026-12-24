import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { financialYear, istDayRangeFromIso, nowIst } from '../../utils/datetime';
import { garmentCounterKey, nextSequence, orderCounterKey } from '../../utils/counter';
import {
  calcIgst,
  formatPaiseAsInr,
  roundToNearestRupee,
  rupeesToPaise,
  splitIntraStateGst,
} from '../../utils/money';
import { escapeRegExp } from '../../utils/regex';
import { Customer, type CustomerDoc } from '../customers/customers.model';
import { Payment, type PaymentDoc, type PaymentMethod, type PaymentTxnType } from '../payments/payments.model';
import { debitWalletForOrder, refundWalletForOrder } from '../wallet/wallet.service';
import { PriceListCategory } from '../pricelist/pricelistCategory.model';
import { PriceListItem } from '../pricelist/pricelistItem.model';
import { Store, type StoreDoc } from '../stores/stores.model';
import { AuditLog } from '../audit/audit.model';
import { createAppNotification } from '../notifications/appNotification.service';
import { Order, type GarmentCondition, type OrderDoc, type OrderStatus, type PaymentStatus } from './orders.model';
import { derivePaymentStatus } from './orderPayments';

/** One order line as sent by the client: a price-list item plus either
 * per-piece details (variant + qty) or per-kg details (weight + garments). */
export interface CreateOrderLineInput {
  priceListItemId: string;
  /** per-piece: which variant (size). Defaults to the item's first variant. */
  variantId?: string;
  /** per-piece: number of garments. */
  qty?: number;
  /** per-kg: billed weight (e.g. 2.5). */
  weightKg?: number;
  /** per-kg: the individual garments to tag with barcodes (no per-garment price). */
  garments?: GarmentInput[];
}

/** A tracked garment inside a per-kg line — a label + a count, each piece barcoded. */
export interface GarmentInput {
  typeName: string;
  qty: number;
}

/** An extra chargeable line added at the counter (stain removal, defect handling, express care). */
export interface AddonInput {
  name: string;
  /** Integer paise. */
  pricePaise: number;
  /** Optional: the garment this add-on applies to (e.g. "Shirt"); omitted = whole order. */
  forItem?: string;
}

/** SAC for miscellaneous services — snapshotted onto add-on charge lines. */
const ADDON_SAC = '9997';

export interface CreateOrderInput {
  customerId: string;
  lines: CreateOrderLineInput[];
  /** Extra chargeable add-ons (stain/defect handling etc.) — appended as charge lines. */
  addons?: AddonInput[];
  /** Order discount as a percent of the subtotal (0–store cap). Takes precedence over discountAmount if both are sent. */
  discountPct?: number;
  /** Order discount as a flat rupee amount (alternative to discountPct). */
  discountAmount?: number;
  /** Required whenever a discount is given. */
  discountReason?: string;
  /** Rupees — converted to paise. */
  advanceAmount?: number;
  advanceMethod?: 'cash' | 'upi';
  /** ISO date; defaults to 2 days out if omitted. */
  expectedReadyAt?: string;
  notes?: string;
}

/** Same state (case/space-insensitive) -> CGST+SGST; otherwise IGST (AGENTS.md section 6). */
function isIntraState(storeState: string, customerState: string | null): boolean {
  if (!customerState) return true;
  return storeState.trim().toLowerCase() === customerState.trim().toLowerCase();
}

/**
 * A line as built in memory before the order is written. Two kinds share one
 * shape (AGENTS.md section 5):
 *  - garment line (lineType 'item', garmentSeq set) -> gets a barcode tag. For
 *    per-piece it carries the price; for per-kg it's tracking-only (price 0).
 *  - charge line (lineType 'charge', garmentSeq null) -> the per-kg weight fee;
 *    carries the money, never a barcode.
 */
interface BuiltLine {
  lineType: 'item' | 'charge';
  /** null for add-on charge lines — they aren't price-list items. */
  priceListItemId: Types.ObjectId | null;
  /** per-piece garment lines: the chosen size/variant, so an edit can reopen it exactly. */
  variantId?: Types.ObjectId | null;
  description: string;
  service: string;
  categoryName: string;
  garmentSeq: number | null;
  continuousNumber: number | null;
  barcodeValue: string | null;
  qty: number;
  unitPrice: number;
  sacCode: string;
  gstRate: number;
  lineTotal: number;
  weightKg: number | null;
  /** Add-on lines only: which garment the extra is for; null = whole order. */
  addonForItem?: string | null;
  /** Per-piece garment lines: physical pieces this item is (a "2 Pc Suit" = 2). Default 1. */
  pieceCount?: number;
  /** This physical piece's name within a named set (e.g. "Choli"); null if unnamed. */
  pieceLabel?: string | null;
}

interface ComputedOrderFields {
  lines: BuiltLine[];
  subtotal: number;
  discount: number;
  discountPct: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  advancePaise: number;
  paymentStatus: PaymentStatus;
  expectedReadyAt: Date;
}

/**
 * The single pricing engine: turns an order input (items, add-ons, discount,
 * advance) into priced+tagged lines and totals. Shared by createOrder and
 * editOrder so a new order and an edited one are costed the exact same way.
 * The garment seq/barcodes use the given order seq, so an edit regenerates tags
 * under the same order ref.
 */
async function computeOrderFields(
  input: CreateOrderInput,
  store: StoreDoc,
  customer: CustomerDoc,
  storeId: string,
  seqPadded: string,
  fyLabel: string,
): Promise<ComputedOrderFields> {
  const itemIds = input.lines.map((l) => l.priceListItemId);
  const priceListItems = await PriceListItem.find({ _id: { $in: itemIds }, isActive: true });
  const itemById = new Map(priceListItems.map((item) => [item._id.toString(), item]));

  const categoryIds = [...new Set(priceListItems.map((item) => item.categoryId.toString()))];
  const categories = await PriceListCategory.find({ _id: { $in: categoryIds } });
  const categoryById = new Map(categories.map((c) => [c._id.toString(), c]));

  const intraState = isIntraState(store.address.state, customer.state ?? null);
  // Master GST switch (Phase 4): when the store isn't GST-enabled, every line's
  // effective rate is 0 and the bill shows no tax. Snapshotted per line below.
  const gstEnabled = store.gstEnabled === true;
  const rateFor = (itemRate: number) => (gstEnabled ? itemRate : 0);

  // Subtotal accumulates gross (pre-discount) line totals; GST is computed
  // after the discount is applied (below), since a discount reduces the
  // taxable value (Sec 15(3)).
  let subtotal = 0;

  // Every physical garment gets its own barcode tag; the barcode encodes only
  // the stable id {storeCode}/{FY}/{orderSeq}-{garmentSeq}. For per-kg lines
  // the weight sets the price (one charge line) while the garments are listed
  // and tagged separately (price 0).
  const lines: BuiltLine[] = [];
  let garmentIndex = 0;

  const pushGarment = async (
    item: (typeof priceListItems)[number],
    category: NonNullable<ReturnType<typeof categoryById.get>>,
    description: string,
    unitPrice: number,
    gstRate: number,
    pieceCount = 1,
    pieceLabel: string | null = null,
    variantId: Types.ObjectId | null = null,
  ): Promise<void> => {
    garmentIndex += 1;
    subtotal += unitPrice;
    // Sequential - fine at laundry scale (tens of garments, not thousands).
    // eslint-disable-next-line no-await-in-loop
    const continuousNumber = await nextSequence(garmentCounterKey(storeId));
    const garmentSeqPadded = String(garmentIndex).padStart(2, '0');
    lines.push({
      lineType: 'item',
      priceListItemId: item._id,
      variantId,
      description,
      service: category.service,
      categoryName: category.name,
      garmentSeq: garmentIndex,
      continuousNumber,
      barcodeValue: `${store.code}/${fyLabel}/${seqPadded}-${garmentSeqPadded}`,
      qty: 1,
      unitPrice,
      sacCode: item.sacCode,
      gstRate,
      lineTotal: unitPrice,
      weightKg: null,
      pieceCount,
      pieceLabel,
    });
  };

  for (const lineInput of input.lines) {
    const item = itemById.get(lineInput.priceListItemId);
    if (!item) {
      throw ApiError.badRequest(`Item not found or inactive: ${lineInput.priceListItemId}`);
    }
    const category = categoryById.get(item.categoryId.toString());
    if (!category) {
      throw ApiError.badRequest(`Category not found for item: ${item.name}`);
    }

    if (item.pricingMode === 'per_kg') {
      const weightKg = lineInput.weightKg ?? 0;
      if (weightKg <= 0) {
        throw ApiError.badRequest(`Enter a weight for ${item.name}`);
      }
      const garments = lineInput.garments ?? [];
      const totalPieces = garments.reduce((n, g) => n + (g.qty || 0), 0);
      if (totalPieces < 1) {
        throw ApiError.badRequest(`List at least one garment for ${item.name}`);
      }
      const ratePerKg = item.ratePerKg ?? 0;
      const charge = Math.round(weightKg * ratePerKg);

      subtotal += charge;
      lines.push({
        lineType: 'charge',
        priceListItemId: item._id,
        description: `${item.name} - ${weightKg} kg @ ${formatPaiseAsInr(ratePerKg)}/kg`,
        service: category.service,
        categoryName: category.name,
        garmentSeq: null,
        continuousNumber: null,
        barcodeValue: null,
        qty: 1,
        unitPrice: charge,
        sacCode: item.sacCode,
        gstRate: rateFor(item.gstRate),
        lineTotal: charge,
        weightKg,
      });

      for (const garment of garments) {
        const typeName = garment.typeName?.trim();
        if (!typeName) throw ApiError.badRequest('Garment name is required');
        for (let unit = 0; unit < garment.qty; unit += 1) {
          // Tracking-only tag: price 0, so it never double-charges the weight fee.
          // eslint-disable-next-line no-await-in-loop
          await pushGarment(item, category, typeName, 0, 0);
        }
      }
    } else {
      // per_piece
      const variant = lineInput.variantId
        ? item.variants.find((v) => v._id.toString() === lineInput.variantId)
        : item.variants[0];
      if (!variant) {
        throw ApiError.badRequest(`Choose a size for ${item.name}`);
      }
      const qty = lineInput.qty ?? 1;
      if (qty < 1) throw ApiError.badRequest(`Qty must be at least 1 for ${item.name}`);
      const label = variant.label && variant.label.toLowerCase() !== 'standard' ? ` - ${variant.label}` : '';
      const description = `${item.name}${label}`;
      // A multi-piece item (e.g. "2 Pc Suit") is several physical garments: tag
      // each one so none is misplaced, but charge the set price once — the first
      // piece carries the price, the rest are ₹0 tracking tags (as per-kg does).
      const pieceCount = item.pieceCount && item.pieceCount > 0 ? item.pieceCount : 1;
      const pieceLabels = (item.pieceLabels ?? []) as string[];
      for (let unit = 0; unit < qty; unit += 1) {
        for (let piece = 0; piece < pieceCount; piece += 1) {
          const priced = piece === 0;
          // eslint-disable-next-line no-await-in-loop
          await pushGarment(
            item,
            category,
            description,
            priced ? variant.pricePaise : 0,
            priced ? rateFor(item.gstRate) : 0,
            pieceCount,
            pieceLabels[piece]?.trim() || null,
            variant._id,
          );
        }
      }
    }
  }

  // --- Add-ons: extra chargeable lines (stain/defect handling, express care).
  // No barcode, no garment count, no GST of their own — the price the counter
  // typed is exactly what the customer pays. They join the subtotal here so the
  // per-store discount and totals below treat them like any other charge line.
  for (const addon of input.addons ?? []) {
    const name = addon.name?.trim();
    const pricePaise = Math.round(Number(addon.pricePaise));
    if (!name || !Number.isFinite(pricePaise) || pricePaise <= 0) continue;
    subtotal += pricePaise;
    lines.push({
      lineType: 'charge',
      priceListItemId: null,
      description: name,
      service: 'addon',
      categoryName: 'Add-on',
      garmentSeq: null,
      continuousNumber: null,
      barcodeValue: null,
      qty: 1,
      unitPrice: pricePaise,
      sacCode: ADDON_SAC,
      gstRate: 0,
      lineTotal: pricePaise,
      weightKg: null,
      addonForItem: addon.forItem?.trim() || null,
    });
  }

  // --- Discount (deducted before GST, capped per store — AGENTS.md §6) ---
  const cap = store.maxDiscountPct ?? 20;
  let discount = 0;
  if (input.discountPct && input.discountPct > 0) {
    discount = Math.round((subtotal * input.discountPct) / 100);
  } else if (input.discountAmount && input.discountAmount > 0) {
    discount = rupeesToPaise(input.discountAmount);
  }
  discount = Math.max(0, Math.min(discount, subtotal));
  const maxDiscount = Math.floor((subtotal * cap) / 100);
  if (discount > maxDiscount) {
    throw ApiError.badRequest(
      `Discount exceeds this store's ${cap}% cap (max ${formatPaiseAsInr(maxDiscount)}).`,
    );
  }
  if (discount > 0 && !input.discountReason?.trim()) {
    throw ApiError.badRequest('A discount needs a reason.');
  }
  const discountPct = subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0;

  // GST on the net, with the discount allocated across chargeable lines
  // proportionally (the last line absorbs any rounding remainder).
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  const chargeable = lines.filter((l) => l.lineTotal > 0);
  let allocated = 0;
  chargeable.forEach((l, idx) => {
    const share =
      idx === chargeable.length - 1
        ? discount - allocated
        : subtotal > 0
          ? Math.round((discount * l.lineTotal) / subtotal)
          : 0;
    allocated += share;
    const net = l.lineTotal - share;
    if (l.gstRate > 0 && net > 0) {
      if (intraState) {
        const s = splitIntraStateGst(net, l.gstRate);
        cgst += s.cgst;
        sgst += s.sgst;
      } else {
        igst += calcIgst(net, l.gstRate);
      }
    }
  });

  const taxableValue = subtotal - discount;
  const { rounded, roundOff } = roundToNearestRupee(taxableValue + cgst + sgst + igst);

  const advancePaise = input.advanceAmount ? rupeesToPaise(input.advanceAmount) : 0;
  if (advancePaise > rounded) {
    throw ApiError.badRequest(
      `Advance ${formatPaiseAsInr(advancePaise)} exceeds the order total ${formatPaiseAsInr(rounded)}.`,
    );
  }

  const expectedReadyAt = input.expectedReadyAt
    ? new Date(input.expectedReadyAt)
    : new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);

  const paymentStatus = derivePaymentStatus(advancePaise, rounded);

  return {
    lines,
    subtotal,
    discount,
    discountPct,
    taxableValue,
    cgst,
    sgst,
    igst,
    roundOff,
    total: rounded,
    advancePaise,
    paymentStatus,
    expectedReadyAt,
  };
}

export async function createOrder(input: CreateOrderInput, storeId: string, userId: string): Promise<OrderDoc> {
  const store = await Store.findById(storeId);
  if (!store) throw ApiError.badRequest('Store not found');
  const customer = await Customer.findOne({ _id: input.customerId, storeId });
  if (!customer) throw ApiError.badRequest('Customer not found');

  const fy = financialYear();
  const seq = await nextSequence(orderCounterKey(storeId, fy.label));
  const seqPadded = String(seq).padStart(6, '0');
  const orderRef = `${store.code}/${fy.label}/${seqPadded}`;

  const c = await computeOrderFields(input, store, customer, storeId, seqPadded, fy.label);

  // Create unpaid, then apply the advance (if any) through the one guarded
  // payment path. amountPaid and the Payment ledger can never disagree, even if
  // a write fails midway (GUARDRAIL #16).
  const order = await Order.create({
    storeId,
    customerId: customer._id,
    orderRef,
    fyLabel: fy.label,
    seq,
    status: 'BOOKED',
    statusHistory: [{ status: 'BOOKED', at: new Date(), by: userId }],
    lines: c.lines,
    subtotal: c.subtotal,
    discount: c.discount,
    discountPct: c.discountPct,
    discountReason: input.discountReason?.trim() || null,
    taxableValue: c.taxableValue,
    cgst: c.cgst,
    sgst: c.sgst,
    igst: c.igst,
    roundOff: c.roundOff,
    total: c.total,
    paymentStatus: 'unpaid',
    amountPaid: 0,
    expectedReadyAt: c.expectedReadyAt,
    notes: input.notes ?? null,
    createdBy: userId,
  });

  if (c.advancePaise > 0) {
    try {
      const applied = await applyPayment({
        orderId: order._id,
        storeId: order.storeId,
        storeFilter: { storeId },
        amountPaise: c.advancePaise,
        method: input.advanceMethod ?? 'cash',
        type: 'advance',
        userId,
        // The order_created feed entry below already announces the booking;
        // don't double-notify. The advance is still audited inside applyPayment.
        notify: false,
      });
      order.amountPaid = applied.order.amountPaid;
      order.paymentStatus = applied.order.paymentStatus;
    } catch (err) {
      // The order is already saved. A failed advance must neither fail order
      // creation nor leave a phantom-paid amount: the order stays unpaid and the
      // counter re-collects. Logged for reconciliation.
      // eslint-disable-next-line no-console
      console.error(`[createOrder] advance payment failed for ${order.orderRef}; left unpaid:`, err);
    }
  }

  // Activity-feed entry for the store's notification bell (best-effort -
  // never blocks or fails the order).
  await createAppNotification({
    storeId,
    type: 'order_created',
    title: `New order - ${store.name}`,
    message: `${order.orderRef} - ${customer.name} - ${order.lines.filter((l) => l.garmentSeq != null).length} pcs`,
    orderId: order._id,
  });

  return order;
}

/**
 * Full edit of a still-BOOKED order (not yet handed to HQ): items, add-ons,
 * discount and delivery date, rebuilt through the SAME pricing engine as
 * createOrder (one source of truth). The garments — and their barcode tags —
 * are regenerated, so reprint tags after a change. Money already collected is
 * kept and the balance re-derived; payments are never rewritten. Store-owned,
 * revision-counted and audited. The customer is taken from the order, not the body.
 */
export async function editOrder(
  orderId: string,
  storeFilter: Record<string, unknown>,
  input: Omit<CreateOrderInput, 'customerId'>,
  userId: string,
): Promise<OrderDoc> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) throw ApiError.notFound('Order not found');
  if (order.status !== 'BOOKED') {
    throw ApiError.badRequest('Only a booked order (not yet sent to HQ) can be edited.');
  }
  const before = { total: order.total, discount: order.discount };

  const store = await Store.findById(order.storeId);
  if (!store) throw ApiError.badRequest('Store not found');
  const customer = await Customer.findOne({ _id: order.customerId, storeId: order.storeId });
  if (!customer) throw ApiError.badRequest('Customer not found');

  const seqPadded = String(order.seq).padStart(6, '0');
  const c = await computeOrderFields(
    { ...input, customerId: order.customerId.toString() },
    store,
    customer,
    order.storeId.toString(),
    seqPadded,
    order.fyLabel,
  );

  order.set('lines', c.lines);
  order.subtotal = c.subtotal;
  order.discount = c.discount;
  order.discountPct = c.discountPct;
  order.discountReason = input.discountReason?.trim() || null;
  order.taxableValue = c.taxableValue;
  order.cgst = c.cgst;
  order.sgst = c.sgst;
  order.igst = c.igst;
  order.roundOff = c.roundOff;
  order.total = c.total;
  if (input.expectedReadyAt) order.expectedReadyAt = c.expectedReadyAt;
  // Keep the money already collected; re-derive balance/status from the new total.
  order.paymentStatus = order.amountPaid >= c.total ? 'paid' : order.amountPaid > 0 ? 'partial' : 'unpaid';
  order.revisionCount = (order.revisionCount ?? 0) + 1;
  await order.save();

  await AuditLog.create({
    storeId: order.storeId,
    userId,
    action: 'order_edited',
    entityType: 'Order',
    entityId: order._id,
    before,
    after: { orderRef: order.orderRef, revision: order.revisionCount, total: c.total, discount: c.discount },
  });

  return order;
}

export interface OrderWithDetails {
  order: OrderDoc;
  customer: CustomerDoc | null;
  store: StoreDoc | null;
}

export async function getOrderWithDetails(
  orderId: string,
  storeFilter: Record<string, unknown>,
): Promise<OrderWithDetails> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const [customer, store] = await Promise.all([
    Customer.findById(order.customerId),
    Store.findById(order.storeId),
  ]);

  return { order, customer, store };
}

/**
 * Mongoose's usual query casting (string -> ObjectId) only applies to
 * find()/countDocuments() style calls, not aggregate()'s $match — so any
 * filter destined for an aggregation pipeline needs its ids cast by hand or
 * it silently matches nothing.
 */
function normalizeStoreFilter(storeFilter: Record<string, unknown>): Record<string, unknown> {
  if ('storeId' in storeFilter) {
    return { storeId: new Types.ObjectId(storeFilter.storeId as string) };
  }
  return {};
}

export interface ListOrdersParams {
  customerId?: string;
  customerName?: string;
  /** "All" search box: matches customer name OR challan in one field. */
  q?: string;
  /** Customer code, e.g. NL04-C00007 (partial match). */
  customerCode?: string;
  orderNumber?: string;
  /** Challan number, e.g. "NL02-9" or just "9" — matches the per-store sequence. */
  challan?: string;
  /** Order total in rupees — finds orders of that amount. */
  amount?: number;
  status?: OrderStatus;
  /** Operational grouping (new / processing / ready / delivered / onHold). Takes precedence over activeOnly. */
  bucket?: OrderBucket;
  /** Convenience filter for the work queue: everything not yet delivered/closed/cancelled. */
  activeOnly?: boolean;
  /** ISO date, inclusive. */
  dateFrom?: string;
  /** ISO date, inclusive (end of day). */
  dateTo?: string;
  /** Delivery-plan drill-down: orders DUE on this IST day (expectedReadyAt), "yyyy-mm-dd". */
  dueOn?: string;
  /** Delivery-plan drill-down: the overdue backlog (past due, not delivered). */
  overdue?: boolean;
  page?: number;
  limit?: number;
}

const ACTIVE_STATUSES: OrderStatus[] = ['BOOKED', 'SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE', 'READY_AT_STORE', 'ON_HOLD'];

/**
 * Operational buckets used by the order-tracking screens. These group the
 * raw lifecycle states into the stages an owner actually thinks in:
 *   new        — booked at the counter, garments not yet taken in
 *   processing — in the shop being worked on
 *   ready      — work finished, waiting for the customer to collect
 *   delivered  — handed over / closed
 *   onHold     — paused or cancelled, needs attention
 */
export const ORDER_BUCKETS = {
  new: ['BOOKED'],
  processing: ['SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE'],
  ready: ['READY_AT_STORE'],
  delivered: ['DELIVERED', 'CLOSED'],
  onHold: ['ON_HOLD', 'CANCELLED'],
} as const satisfies Record<string, readonly OrderStatus[]>;

export type OrderBucket = keyof typeof ORDER_BUCKETS;

export interface OrderReportRow {
  _id: string;
  orderRef: string;
  /** Short challan number: {storeCode}-{seq}, e.g. NL04-1. */
  challanNo: string;
  createdAt: Date;
  status: string;
  paymentStatus: string;
  expectedReadyAt: Date | null;
  storeId: string;
  /** Populated so HQ's cross-store list can show which store an order belongs to. */
  storeName: string;
  storeCode: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  pieces: number;
  /** Paise. No discount system yet, so gross === net. */
  grossAmount: number;
  discount: number;
  netAmount: number;
  paid: number;
  balance: number;
}

export interface OrderReportTotals {
  pieces: number;
  grossAmount: number;
  discount: number;
  netAmount: number;
  paid: number;
  balance: number;
}

export interface ListOrdersResult {
  orders: OrderReportRow[];
  totals: OrderReportTotals;
  total: number;
  page: number;
  limit: number;
}

/**
 * Powers both the customer detail page's order history and the Reports >
 * Order Report screen. Totals are computed over the *entire* filtered set
 * via aggregation, not just the current page, so the totals row is always
 * correct regardless of pagination.
 */
export async function listOrders(
  storeFilter: Record<string, unknown>,
  params: ListOrdersParams,
): Promise<ListOrdersResult> {
  const filter: Record<string, unknown> = normalizeStoreFilter(storeFilter);

  if (params.customerId) {
    filter.customerId = new Types.ObjectId(params.customerId);
  } else if (params.customerName || params.customerCode) {
    const customerStoreQuery: Record<string, unknown> = 'storeId' in filter ? { storeId: filter.storeId } : {};
    const customerMatch: Record<string, unknown> = { ...customerStoreQuery };
    if (params.customerName) customerMatch.name = new RegExp(escapeRegExp(params.customerName), 'i');
    if (params.customerCode) customerMatch.customerCode = new RegExp(escapeRegExp(params.customerCode), 'i');
    const matches = await Customer.find(customerMatch).select('_id');
    filter.customerId = { $in: matches.map((c) => c._id) };
  }

  // "All" search: one box that matches customer name OR challan (per-store seq).
  if (params.q?.trim()) {
    const q = params.q.trim();
    const customerStoreQuery: Record<string, unknown> = 'storeId' in filter ? { storeId: filter.storeId } : {};
    const nameMatches = await Customer.find({ ...customerStoreQuery, name: new RegExp(escapeRegExp(q), 'i') }).select('_id');
    const or: Record<string, unknown>[] = [{ customerId: { $in: nameMatches.map((c) => c._id) } }];
    const seq = Number.parseInt(q.split('-').pop() ?? '', 10);
    if (Number.isFinite(seq)) or.push({ seq });
    filter.$or = or;
  }

  if (params.orderNumber) {
    filter.orderRef = new RegExp(escapeRegExp(params.orderNumber), 'i');
  }

  // Challan = {storeCode}-{seq}; the seq (part after the last dash, or a bare
  // number) is the per-store sequence. Store scope keeps it unambiguous.
  if (params.challan) {
    const seq = Number.parseInt(params.challan.split('-').pop() ?? '', 10);
    if (Number.isFinite(seq)) filter.seq = seq;
  }

  // Search by price: orders whose total is that many rupees (rounded to the rupee).
  if (params.amount != null && !Number.isNaN(Number(params.amount))) {
    filter.total = Math.round(Number(params.amount) * 100);
  }

  if (params.status) {
    filter.status = params.status;
  } else if (params.bucket && ORDER_BUCKETS[params.bucket]) {
    filter.status = { $in: [...ORDER_BUCKETS[params.bucket]] };
  } else if (params.activeOnly) {
    filter.status = { $in: ACTIVE_STATUSES };
  }

  if (params.dateFrom || params.dateTo) {
    const createdAt: Record<string, Date> = {};
    if (params.dateFrom) createdAt.$gte = new Date(params.dateFrom);
    if (params.dateTo) createdAt.$lte = new Date(new Date(params.dateTo).getTime() + 24 * 60 * 60 * 1000 - 1);
    filter.createdAt = createdAt;
  }

  // Delivery-plan drill-downs (filter on the delivery date, not createdAt).
  if (params.overdue) {
    // Past their delivery date and still not delivered — overrides any status filter.
    filter.expectedReadyAt = { $lt: nowIst().startOf('day').toUTC().toJSDate() };
    filter.status = { $nin: ['DELIVERED', 'CLOSED', 'CANCELLED'] };
  } else if (params.dueOn) {
    const range = istDayRangeFromIso(params.dueOn);
    if (range) {
      filter.expectedReadyAt = { $gte: range.start, $lt: range.end };
      // Match the delivery-plan card, which counts deliveries due (cancelled excluded).
      if (!filter.status) filter.status = { $ne: 'CANCELLED' };
    }
  }

  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 20, 100);

  const [orders, total, totalsAgg] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
    Order.aggregate<{ pieces: number; grossAmount: number; discount: number; netAmount: number; paid: number }>([
      { $match: filter },
      {
        $group: {
          _id: null,
          pieces: {
            $sum: { $size: { $filter: { input: '$lines', as: 'l', cond: { $eq: ['$$l.lineType', 'item'] } } } },
          },
          // Cancelled orders are money we never earned — kept in the row list as a
          // record, but dropped from the money totals. Older orders predate
          // subtotal/discount; fall back so totals stay sane. (AGENTS.md §16.12.)
          grossAmount: { $sum: { $cond: [{ $ne: ['$status', 'CANCELLED'] }, { $ifNull: ['$subtotal', '$total'] }, 0] } },
          discount: { $sum: { $cond: [{ $ne: ['$status', 'CANCELLED'] }, { $ifNull: ['$discount', 0] }, 0] } },
          netAmount: { $sum: { $cond: [{ $ne: ['$status', 'CANCELLED'] }, '$total', 0] } },
          paid: { $sum: { $cond: [{ $ne: ['$status', 'CANCELLED'] }, '$amountPaid', 0] } },
        },
      },
    ]),
  ]);

  // Batch-load the related docs for just this page's rows — avoids an N+1
  // lookup per order (AGENTS.md §11).
  const customerIds = [...new Set(orders.map((o) => o.customerId.toString()))];
  const storeIds = [...new Set(orders.map((o) => o.storeId.toString()))];
  const [customers, stores] = await Promise.all([
    Customer.find({ _id: { $in: customerIds } }),
    Store.find({ _id: { $in: storeIds } }),
  ]);
  const customerById = new Map(customers.map((c) => [c._id.toString(), c]));
  const storeById = new Map(stores.map((s) => [s._id.toString(), s]));

  const rows: OrderReportRow[] = orders.map((order) => {
    const customer = customerById.get(order.customerId.toString());
    const store = storeById.get(order.storeId.toString());
    const pieces = order.lines.filter((l) => l.lineType === 'item').length;
    return {
      _id: order._id.toString(),
      orderRef: order.orderRef,
      challanNo: `${store?.code ?? '—'}-${order.seq}`,
      createdAt: order.createdAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      expectedReadyAt: order.expectedReadyAt ?? null,
      storeId: order.storeId.toString(),
      storeName: store?.name ?? '—',
      storeCode: store?.code ?? '—',
      customerId: order.customerId.toString(),
      customerCode: customer?.customerCode ?? '—',
      customerName: customer?.name ?? 'Unknown',
      customerPhone: customer?.phone ?? '',
      customerAddress: customer ? [customer.address, customer.city].filter(Boolean).join(', ') : '',
      pieces,
      grossAmount: order.subtotal || order.total,
      discount: order.discount ?? 0,
      netAmount: order.total,
      paid: order.amountPaid,
      balance: order.total - order.amountPaid,
    };
  });

  const totalsRow = totalsAgg[0];
  const totals: OrderReportTotals = {
    pieces: totalsRow?.pieces ?? 0,
    grossAmount: totalsRow?.grossAmount ?? 0,
    discount: totalsRow?.discount ?? 0,
    netAmount: totalsRow?.netAmount ?? 0,
    paid: totalsRow?.paid ?? 0,
    balance: (totalsRow?.netAmount ?? 0) - (totalsRow?.paid ?? 0),
  };

  return { orders: rows, totals, total, page, limit };
}

/** 'auto' lets the server pick receive vs dispatch from where the order is. */
export type ScanOp = 'receive' | 'dispatch' | 'auto';
type ResolvedScanOp = 'receive' | 'dispatch';

export interface ScanResult {
  /** The operation actually performed (never 'auto'). */
  op: ResolvedScanOp;
  barcode: string;
  orderId: string;
  orderRef: string;
  /** {storeCode}-{orderSeq}, e.g. NL03-1. */
  challanNo: string;
  storeName: string;
  customerName: string;
  garmentLabel: string;
  garmentSeq: number;
  expected: number;
  scanned: number;
  remaining: number;
  complete: boolean;
  status: OrderStatus;
  /** true = this garment was already scanned for this op; the scan was skipped and nothing changed. */
  duplicate: boolean;
}

const SCAN_OPS = {
  receive: { from: 'SENT_TO_HQ', to: 'RECEIVED_AT_HQ', atField: 'receivedAtHqAt', byField: 'receivedAtHqBy', verb: 'received at HQ' },
  dispatch: { from: 'RECEIVED_AT_HQ', to: 'DISPATCHED_TO_STORE', atField: 'dispatchedAt', byField: 'dispatchedBy', verb: 'dispatched' },
} as const satisfies Record<ResolvedScanOp, { from: OrderStatus; to: OrderStatus; atField: string; byField: string; verb: string }>;

/** Auto mode: ignore a dispatch scan on a piece received less than this ago (accidental re-scan guard). */
const RECEIVE_TO_DISPATCH_COOLDOWN_MS = 2 * 60 * 1000;

/**
 * Records one garment scan for Receive-at-HQ or Dispatch. The HQ-operator gate
 * is enforced in the controller. Here we find the garment by its barcode,
 * validate it for the operation, mark it exactly once (atomic guarded update,
 * so a retry or a concurrent scan can't double-count), and auto-advance the
 * order's status when its last piece is scanned. Counts are read from the DB —
 * never trusted from the client.
 *
 * A garment scanned twice is a **soft skip**: it changes nothing (no second
 * count, no status change) and comes back with `duplicate: true` and the current
 * counts, so the operator can keep scanning without a hard error.
 */
export async function scanGarment(barcode: string, op: ScanOp, userId: string): Promise<ScanResult> {
  const code = barcode.trim();
  if (!code) throw ApiError.badRequest('Empty barcode.');

  const order = await Order.findOne({ 'lines.barcodeValue': code });
  const line = order?.lines.find((l) => l.barcodeValue === code);
  if (!order || !line) throw ApiError.notFound(`Unknown barcode — no garment found for "${code}".`);

  const [store, customer] = await Promise.all([Store.findById(order.storeId), Customer.findById(order.customerId)]);
  const challanNo = `${store?.code ?? '—'}-${order.seq}`;

  // 'auto' picks the operation from where the order is in its lifecycle, so the
  // operator never has to switch Receive/Dispatch by hand. An already-handled
  // piece resolves by which stamp it carries, so a re-scan still reads as a skip.
  let resolvedOp: ResolvedScanOp;
  if (op === 'auto') {
    if (order.status === 'SENT_TO_HQ') resolvedOp = 'receive';
    else if (order.status === 'RECEIVED_AT_HQ' || order.status === 'IN_PROCESS' || order.status === 'QC') {
      // Guard the receive→dispatch bleed: a piece re-scanned within the cooldown
      // after being received is treated as a receive-duplicate skip, not a
      // dispatch — so an accidental re-wave right after the last receive-scan
      // can't start dispatching. The explicit "Dispatch" tab bypasses this.
      const justReceived =
        line.receivedAtHqAt && Date.now() - new Date(line.receivedAtHqAt).getTime() < RECEIVE_TO_DISPATCH_COOLDOWN_MS;
      resolvedOp = justReceived ? 'receive' : 'dispatch';
    } else if (line.dispatchedAt) resolvedOp = 'dispatch';
    else if (line.receivedAtHqAt) resolvedOp = 'receive';
    else throw ApiError.badRequest(`${challanNo} is ${order.status} — not at a receive or dispatch step.`);
  } else {
    resolvedOp = op;
  }
  const cfg = SCAN_OPS[resolvedOp];

  const base = {
    op: resolvedOp,
    barcode: code,
    orderId: order._id.toString(),
    orderRef: order.orderRef,
    challanNo,
    storeName: store?.name ?? '—',
    customerName: customer?.name ?? '—',
    garmentLabel: line.pieceLabel ? `${line.description} · ${line.pieceLabel}` : line.description,
    garmentSeq: line.garmentSeq ?? 0,
  };

  const scannedField = (doc: OrderDoc) => {
    const g = doc.lines.filter((l) => l.garmentSeq != null);
    const expected = g.length;
    const scanned = g.filter((l) => (resolvedOp === 'receive' ? l.receivedAtHqAt : l.dispatchedAt)).length;
    return { expected, scanned, remaining: expected - scanned };
  };
  /** A duplicate/already-handled scan — nothing changes, current counts come back. */
  const skip = (doc: OrderDoc): ScanResult => {
    const p = scannedField(doc);
    return { ...base, ...p, complete: p.remaining === 0, status: doc.status, duplicate: true };
  };

  // Scanned twice → skip (no second count, no status change).
  if (resolvedOp === 'receive' ? line.receivedAtHqAt : line.dispatchedAt) {
    return skip(order);
  }

  // Allowed statuses: dispatch supports RECEIVED_AT_HQ, and legacy IN_PROCESS / QC
  const allowedStatuses: OrderStatus[] = resolvedOp === 'dispatch'
    ? ['RECEIVED_AT_HQ', 'IN_PROCESS', 'QC']
    : ['SENT_TO_HQ'];

  // Right point in the lifecycle for this operation?
  if (!allowedStatuses.includes(order.status)) {
    throw ApiError.badRequest(`${challanNo} is ${order.status} — not ready to be ${cfg.verb}.`);
  }

  // Mark this one garment, guarded by {status, this line still unscanned} so a
  // retry or two staff scanning the same tag can't stamp it twice.
  const setFields: Record<string, unknown> = {
    [`lines.$.${cfg.atField}`]: new Date(),
    [`lines.$.${cfg.byField}`]: new Types.ObjectId(userId),
  };
  const marked = await Order.findOneAndUpdate(
    { _id: order._id, status: { $in: allowedStatuses }, lines: { $elemMatch: { barcodeValue: code, [cfg.atField]: null } } },
    { $set: setFields },
    { new: true },
  );
  if (!marked) {
    // Lost the race (a concurrent scan stamped this piece or advanced the order).
    // Re-read and skip — never a double count or a second status transition.
    const fresh = await Order.findById(order._id);
    return skip(fresh ?? order);
  }

  const { expected, scanned, remaining } = scannedField(marked);

  let complete = false;
  let status: OrderStatus = marked.status;
  if (remaining === 0) {
    // Last piece — advance the order (atomic, status-guarded; a concurrent last
    // scan that loses the race still reports complete, never a double transition).
    const advanced = await Order.findOneAndUpdate(
      { _id: marked._id, status: { $in: allowedStatuses } },
      {
        $set: { status: cfg.to },
        $push: { statusHistory: { status: cfg.to, at: new Date(), by: new Types.ObjectId(userId), count: expected, note: null } },
      },
      { new: true },
    );
    complete = true;
    status = cfg.to;
    const notify = advanced ? NOTIFY_ON_STATUS[cfg.to] : undefined;
    if (advanced && notify) {
      await createAppNotification({
        storeId: advanced.storeId,
        type: notify.type,
        title: `${notify.label} · ${store?.name ?? ''}`,
        message: `${advanced.orderRef} · ${customer?.name ?? ''}`,
        orderId: advanced._id,
      });
    }
  }

  return { ...base, expected, scanned, remaining, complete, status, duplicate: false };
}

export interface OrderBucketCounts {
  new: number;
  processing: number;
  ready: number;
  delivered: number;
  onHold: number;
  all: number;
  /** Delivered/closed but still carrying a balance — money left on the table. */
  unpaid: number;
}

/**
 * Counts per operational bucket, for the tab badges on the tracking screens.
 * One aggregation rather than one query per tab.
 */
export async function getBucketCounts(storeFilter: Record<string, unknown>): Promise<OrderBucketCounts> {
  const match = normalizeStoreFilter(storeFilter);

  const [row] = await Order.aggregate<OrderBucketCounts>([
    { $match: match },
    {
      $group: {
        _id: null,
        all: { $sum: 1 },
        new: { $sum: { $cond: [{ $in: ['$status', [...ORDER_BUCKETS.new]] }, 1, 0] } },
        processing: { $sum: { $cond: [{ $in: ['$status', [...ORDER_BUCKETS.processing]] }, 1, 0] } },
        ready: { $sum: { $cond: [{ $in: ['$status', [...ORDER_BUCKETS.ready]] }, 1, 0] } },
        delivered: { $sum: { $cond: [{ $in: ['$status', [...ORDER_BUCKETS.delivered]] }, 1, 0] } },
        onHold: { $sum: { $cond: [{ $in: ['$status', [...ORDER_BUCKETS.onHold]] }, 1, 0] } },
        unpaid: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ['$status', [...ORDER_BUCKETS.delivered]] },
                  { $gt: [{ $subtract: ['$total', '$amountPaid'] }, 0] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  return {
    new: row?.new ?? 0,
    processing: row?.processing ?? 0,
    ready: row?.ready ?? 0,
    delivered: row?.delivered ?? 0,
    onHold: row?.onHold ?? 0,
    all: row?.all ?? 0,
    unpaid: row?.unpaid ?? 0,
  };
}

/**
 * Forward-only lifecycle (AGENTS.md §7). The main path never skips a stage;
 * the few backward edges are real laundry needs — QC can send a garment
 * back to reprocess, and a paused order resumes. Terminal states (CLOSED,
 * CANCELLED) go nowhere.
 */
/** Who performs a transition: the store counter, or the HQ plant. */
export type OrderActor = 'store' | 'hq';
interface Transition {
  to: OrderStatus;
  actor: OrderActor;
}

/**
 * Forward-only, role-gated transition graph (AGENTS.md §7). Store owns the two
 * ends (collect → send, receive back → hand over); HQ owns the wash pipeline.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, Transition[]> = {
  BOOKED: [{ to: 'SENT_TO_HQ', actor: 'store' }, { to: 'CANCELLED', actor: 'store' }],
  SENT_TO_HQ: [{ to: 'RECEIVED_AT_HQ', actor: 'hq' }],
  RECEIVED_AT_HQ: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }, { to: 'ON_HOLD', actor: 'hq' }],
  // Simplified flow: dispatch → delivered (store), delivered is terminal.
  DISPATCHED_TO_STORE: [{ to: 'DELIVERED', actor: 'store' }],
  DELIVERED: [],
  // Legacy statuses kept reachable so existing orders can still finish.
  IN_PROCESS: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }, { to: 'ON_HOLD', actor: 'hq' }],
  QC: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }],
  READY_AT_STORE: [{ to: 'DELIVERED', actor: 'store' }],
  ON_HOLD: [{ to: 'RECEIVED_AT_HQ', actor: 'hq' }, { to: 'CANCELLED', actor: 'hq' }],
  CLOSED: [],
  CANCELLED: [],
};

/** super_admin operates HQ; every store role operates the store counter. */
export function actorForRole(role: string | undefined): OrderActor {
  return role === 'super_admin' ? 'hq' : 'store';
}

/** Next statuses this user may move the order to — drives the UI's buttons. */
export function nextStatusesFor(status: OrderStatus, role: string | undefined): OrderStatus[] {
  const actor = actorForRole(role);
  return (ORDER_TRANSITIONS[status] ?? []).filter((t) => t.actor === actor).map((t) => t.to);
}

/** Steps where the actor counts the pieces they're handing over / receiving. */
const COUNT_STEPS: OrderStatus[] = ['SENT_TO_HQ', 'RECEIVED_AT_HQ', 'DISPATCHED_TO_STORE', 'READY_AT_STORE'];

const NOTIFY_ON_STATUS: Partial<Record<OrderStatus, { type: 'order_sent_to_hq' | 'order_dispatched' | 'order_ready' | 'order_delivered' | 'order_cancelled'; label: string }>> = {
  SENT_TO_HQ: { type: 'order_sent_to_hq', label: 'Bag sent to HQ' },
  DISPATCHED_TO_STORE: { type: 'order_dispatched', label: 'Dispatched to store' },
  READY_AT_STORE: { type: 'order_ready', label: 'Ready for pickup' },
  DELIVERED: { type: 'order_delivered', label: 'Order delivered' },
  CANCELLED: { type: 'order_cancelled', label: 'Order cancelled' },
};

/** Count of physical garments on an order (barcode-bearing lines, not the per-kg charge line). */
function garmentCount(order: OrderDoc): number {
  return order.lines.filter((l) => l.garmentSeq != null).length;
}

/**
 * Advances one order to a new status. The write is a single atomic
 * findOneAndUpdate guarded by the current status (AGENTS.md §7), so two
 * staff scanning the same tag can't double-advance it — the loser gets a
 * 409 instead of a silent overwrite. Each transition is timestamped in
 * statusHistory (IST-safe, UTC-stored) for turnaround reporting.
 */
export interface AdvanceStatusOptions {
  /** Pieces counted at a handshake step (SENT_TO_HQ / RECEIVED_AT_HQ / DISPATCHED / READY_AT_STORE). */
  count?: number;
  /** Free note — reason for hold/cancel, or a comment on a discrepancy. */
  note?: string;
}

export async function advanceOrderStatus(
  orderId: string,
  storeFilter: Record<string, unknown>,
  toStatus: OrderStatus,
  userId: string,
  role: string | undefined,
  options: AdvanceStatusOptions = {},
): Promise<OrderDoc> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const from = order.status;
  const transition = (ORDER_TRANSITIONS[from] ?? []).find((t) => t.to === toStatus);
  if (!transition) {
    throw ApiError.badRequest(`Cannot move an order from ${from} to ${toStatus}`);
  }
  // Role gate: the store counter and the HQ plant each own their own steps.
  if (transition.actor !== actorForRole(role)) {
    const owner = transition.actor === 'hq' ? 'HQ' : 'the store';
    throw ApiError.forbidden(`This step is handled by ${owner}.`);
  }

  // Handshake: at a count step, compare what was counted to what the order holds
  // and record any discrepancy so a missing piece is caught the day it happens.
  let note = options.note?.trim() || null;
  const count = COUNT_STEPS.includes(toStatus) && typeof options.count === 'number' ? options.count : null;
  if (count != null) {
    const expected = garmentCount(order);
    if (count !== expected) {
      const flag = `Counted ${count} of ${expected} pieces`;
      note = note ? `${flag} — ${note}` : flag;
    }
  }

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, ...storeFilter, status: from },
    {
      $set: { status: toStatus },
      $push: { statusHistory: { status: toStatus, at: new Date(), by: new Types.ObjectId(userId), count, note } },
    },
    { new: true },
  );
  if (!updated) {
    throw ApiError.conflict('This order was just updated by someone else — refresh and try again.');
  }

  const notify = NOTIFY_ON_STATUS[toStatus];
  if (notify) {
    const [customer, store] = await Promise.all([
      Customer.findById(updated.customerId),
      Store.findById(updated.storeId),
    ]);
    await createAppNotification({
      storeId: updated.storeId,
      type: notify.type,
      title: `${notify.label} · ${store?.name ?? ''}`,
      message: `${updated.orderRef} · ${customer?.name ?? ''}`,
      orderId: updated._id,
    });
  }

  return updated;
}

export interface BulkAdvanceResult {
  /** Order ids that moved to the target status. */
  updated: string[];
  /** Orders that couldn't move, with why (wrong current status, not this actor's step, race). */
  failed: { id: string; error: string }[];
}

/**
 * Advances many orders to the same status in one request — e.g. a plant marks
 * 20 washed bags DISPATCHED, or a store hands over a batch. Each order goes
 * through the same guarded, role-gated transition as a single move
 * (advanceOrderStatus), so an order in the wrong state is skipped, not forced.
 * Partial success is normal: the result lists what moved and what didn't.
 * Count-step handshakes are skipped in bulk (no per-order piece prompt) — use
 * the single-order flow when you need to reconcile a discrepancy.
 */
export async function bulkAdvanceStatus(
  orderIds: string[],
  storeFilter: Record<string, unknown>,
  toStatus: OrderStatus,
  userId: string,
  role: string | undefined,
): Promise<BulkAdvanceResult> {
  const updated: string[] = [];
  const failed: { id: string; error: string }[] = [];
  // Sequential — bulk is capped at 200 and each move is a guarded atomic write.
  for (const id of orderIds) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await advanceOrderStatus(id, storeFilter, toStatus, userId, role, {});
      updated.push(id);
    } catch (e) {
      failed.push({ id, error: e instanceof ApiError ? e.message : 'Could not update' });
    }
  }
  return { updated, failed };
}

/**
 * Corrects a wrong status (the audited "undo" for the forward-only flow —
 * AGENTS.md §7). Unlike advanceOrderStatus this isn't gated by the transition
 * graph: a manager fixes a mistake (e.g. "marked delivered by error") to any
 * status, with a reason, and it's logged as a correction. Restricted to
 * store_manager and super_admin — not counter staff.
 */
export async function correctStatus(
  orderId: string,
  storeFilter: Record<string, unknown>,
  toStatus: OrderStatus,
  reason: string,
  userId: string,
  role: string | undefined,
): Promise<OrderDoc> {
  if (role !== 'store_manager' && role !== 'super_admin') {
    throw ApiError.forbidden('Only a manager or HQ can correct a status.');
  }
  if (!reason?.trim()) {
    throw ApiError.badRequest('A correction needs a reason.');
  }
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const from = order.status;
  order.status = toStatus;
  order.statusHistory.push({
    status: toStatus,
    at: new Date(),
    by: userId as unknown as Types.ObjectId,
    count: null,
    note: `Correction: ${reason.trim()} (was ${from})`,
    corrected: true,
  });
  await order.save();

  await AuditLog.create({
    storeId: order.storeId,
    userId,
    action: 'status_corrected',
    entityType: 'Order',
    entityId: order._id,
    before: { status: from },
    after: { status: toStatus, reason: reason.trim() },
  });

  return order;
}

export interface RecordPaymentInput {
  /** Rupees — converted to paise. */
  amount: number;
  method: PaymentMethod;
  /** Waive the small leftover (₹1–9) so this payment settles the order. */
  roundOff?: boolean;
}

export interface RecordPaymentResult {
  order: OrderDoc;
  payment: PaymentDoc;
}

interface ApplyPaymentArgs {
  orderId: Types.ObjectId;
  storeId: Types.ObjectId;
  storeFilter: Record<string, unknown>;
  amountPaise: number;
  method: PaymentMethod;
  type: PaymentTxnType;
  userId: string;
  /** Required for method 'wallet'. */
  customer?: CustomerDoc | null;
  /** Write a money-movement AuditLog (default true). */
  audit?: boolean;
  /** Fire the "payment received" store feed entry (default false). */
  notify?: boolean;
}

/**
 * The single guarded path by which money is applied to an order — used for the
 * booking advance and every later collection. Two properties hold under
 * concurrency, without a DB transaction (dev Mongo is standalone):
 *
 *  1. amountPaid can never exceed the order total — the $inc is conditional on
 *     the post-increment amount staying within `total`, so a second concurrent
 *     collection that would overshoot loses and is rejected (AGENTS.md §7,
 *     GUARDRAIL #16).
 *  2. amountPaid never disagrees with the Payment ledger — the increment is
 *     written first, and a later failure (wallet debit, ledger insert)
 *     compensates it back rather than leaving a phantom-paid amount.
 */
/**
 * Sets paymentStatus from the row's own committed amountPaid/total inside the
 * same atomic update that changes amountPaid — so status can never lag a
 * concurrent write. Mirrors derivePaymentStatus() (the unit-tested reference);
 * keep the two in step.
 */
const PAYMENT_STATUS_STAGE: Record<string, unknown> = {
  $set: {
    paymentStatus: {
      $cond: [
        { $gte: ['$amountPaid', '$total'] },
        'paid',
        { $cond: [{ $gt: ['$amountPaid', 0] }, 'partial', 'unpaid'] },
      ],
    },
  },
};

async function applyPayment(args: ApplyPaymentArgs): Promise<RecordPaymentResult> {
  const { orderId, storeId, storeFilter, amountPaise, method, type, userId } = args;
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw ApiError.badRequest('Amount must be greater than 0');
  }

  // Race-proof core: increment only if it keeps amountPaid within the total, and
  // set paymentStatus from the SAME committed amount in one atomic step — so a
  // concurrent collection's stale snapshot can never clobber the status.
  const updated = await Order.findOneAndUpdate(
    { _id: orderId, ...storeFilter, $expr: { $lte: [{ $add: ['$amountPaid', amountPaise] }, '$total'] } },
    [{ $set: { amountPaid: { $add: ['$amountPaid', amountPaise] } } }, PAYMENT_STATUS_STAGE],
    // Mongoose requires updatePipeline:true to accept an aggregation-pipeline update.
    { new: true, updatePipeline: true },
  );
  if (!updated) {
    // Either out of scope / gone, or it would overshoot the balance. Distinguish.
    const exists = await Order.findOne({ _id: orderId, ...storeFilter }).select('total amountPaid');
    if (!exists) throw ApiError.notFound('Order not found');
    const balance = exists.total - exists.amountPaid;
    throw ApiError.badRequest(`Amount exceeds the balance due of ${formatPaiseAsInr(balance)}`);
  }

  // Reverses this call's own increment (amountPaid AND paymentStatus together)
  // when a later step can't complete. A failed reversal is the one thing that
  // strands money, so it is logged for reconciliation rather than swallowed.
  const reverseIncrement = async (): Promise<void> => {
    try {
      await Order.updateOne(
        { _id: orderId },
        [{ $set: { amountPaid: { $subtract: ['$amountPaid', amountPaise] } } }, PAYMENT_STATUS_STAGE],
        { updatePipeline: true },
      );
    } catch (compErr) {
      // eslint-disable-next-line no-console
      console.error(
        `[applyPayment] FAILED to reverse amountPaid (+${amountPaise}) on order ${orderId.toString()} — manual reconciliation needed:`,
        compErr,
      );
    }
  };

  // Wallet debit is itself atomic + non-negative; reverse the increment if it
  // can't be taken.
  if (method === 'wallet') {
    if (!args.customer) {
      await reverseIncrement();
      throw ApiError.badRequest('Customer not found');
    }
    try {
      await debitWalletForOrder(args.customer, amountPaise, orderId, userId);
    } catch (err) {
      await reverseIncrement();
      throw err;
    }
  }

  // Ledger row. If it fails, reverse the increment and — for wallet — return the
  // money through a ledger-writing refund (never a bare balance poke), so both
  // the order ledger and the wallet ledger stay reconstructable.
  let payment: PaymentDoc;
  try {
    payment = await Payment.create({
      storeId,
      orderId,
      type,
      method,
      amount: amountPaise,
      collectedBy: userId,
      collectedAt: new Date(),
    });
  } catch (err) {
    await reverseIncrement();
    if (method === 'wallet' && args.customer) {
      try {
        await refundWalletForOrder(args.customer._id, amountPaise, orderId, userId);
      } catch (refundErr) {
        // eslint-disable-next-line no-console
        console.error(
          `[applyPayment] FAILED to refund wallet for customer ${args.customer._id.toString()} after a failed ledger write — manual reconciliation needed:`,
          refundErr,
        );
      }
    }
    throw err;
  }

  // Side effects are best-effort: the money is durable now, so a failed audit or
  // notification must NOT throw — a 500 here would drop the Idempotency-Key claim
  // and invite a double-collection (and would make createOrder report a live
  // advance as failed). Record the gap in the log instead.
  if (args.audit !== false) {
    try {
      await AuditLog.create({
        storeId,
        userId,
        action: 'payment_collected',
        entityType: 'Order',
        entityId: orderId,
        before: { amountPaid: updated.amountPaid - amountPaise },
        after: { amountPaid: updated.amountPaid, method, type },
      });
    } catch (auditErr) {
      // eslint-disable-next-line no-console
      console.error(`[applyPayment] audit write failed for order ${orderId.toString()} (payment already committed):`, auditErr);
    }
  }

  if (args.notify) {
    try {
      const store = await Store.findById(storeId);
      await createAppNotification({
        storeId,
        type: 'payment_received',
        title: `Payment received · ${store?.name ?? ''}`,
        message: `${updated.orderRef} · ${formatPaiseAsInr(amountPaise)} (${method})`,
        orderId,
      });
    } catch (notifyErr) {
      // eslint-disable-next-line no-console
      console.error(`[applyPayment] notification failed for order ${orderId.toString()} (payment already committed):`, notifyErr);
    }
  }

  return { order: updated, payment };
}

/**
 * Collects a payment against an order (the balance at pickup/delivery, or a
 * top-up). Routed through applyPayment, so it can never overpay the order and
 * the Payment ledger always matches amountPaid, even under concurrent clicks.
 */
export async function recordPayment(
  orderId: string,
  storeFilter: Record<string, unknown>,
  input: RecordPaymentInput,
  userId: string,
): Promise<RecordPaymentResult> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const amountPaise = rupeesToPaise(input.amount);
  if (amountPaise <= 0) {
    throw ApiError.badRequest('Amount must be greater than 0');
  }
  // Friendly pre-check against the current balance; applyPayment's atomic guard
  // is the race backstop that makes overpay impossible under concurrency.
  const balance = order.total - order.amountPaid;
  if (amountPaise > balance) {
    throw ApiError.badRequest(`Amount exceeds the balance due of ${formatPaiseAsInr(balance)}`);
  }

  // Round-off: waive the small leftover (₹1–9) the customer doesn't pay, so the
  // order settles AND revenue reflects only the cash collected. Lower total and
  // roundOff together so the GST identity (total = taxable + gst + roundOff)
  // still holds; the waive is audited for the year-end round-off tally.
  if (input.roundOff) {
    const waived = balance - amountPaise;
    if (waived > 0) {
      if (waived > 900) throw ApiError.badRequest('Round-off can only waive up to ₹9.');
      const res = await Order.updateOne(
        { _id: order._id, ...storeFilter, total: order.total },
        { $inc: { total: -waived, roundOff: -waived } },
      );
      if (res.modifiedCount !== 1) throw ApiError.badRequest('Order changed while collecting — please retry.');
      try {
        await AuditLog.create({
          storeId: order.storeId,
          userId,
          action: 'roundoff_waived',
          entityType: 'Order',
          entityId: order._id,
          before: { total: order.total },
          after: { total: order.total - waived, waived },
        });
      } catch (auditErr) {
        // eslint-disable-next-line no-console
        console.error(`[recordPayment] round-off audit failed for order ${order._id.toString()} (write already committed):`, auditErr);
      }
    }
  }

  let customer: CustomerDoc | null = null;
  if (input.method === 'wallet') {
    customer = await Customer.findById(order.customerId);
    if (!customer) throw ApiError.badRequest('Customer not found');
  }

  return applyPayment({
    orderId: order._id,
    storeId: order.storeId,
    storeFilter,
    amountPaise,
    method: input.method,
    type: 'payment',
    userId,
    customer,
    audit: true,
    notify: true,
  });
}

/**
 * Logs a garment label print (AGENTS.md §5: reprints are logged). Called
 * every time "Print Tags" runs — the first entry in a line's
 * labelReprints is the original print, any entry after that is a reprint,
 * but all of them are worth keeping for the audit trail.
 */
export async function recordLabelPrint(
  orderId: string,
  storeFilter: Record<string, unknown>,
  lineIds: string[] | undefined,
  userId: string,
): Promise<void> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const targetIds = lineIds && lineIds.length > 0 ? new Set(lineIds) : null;
  const now = new Date();
  let touched = 0;

  for (const line of order.lines) {
    if (line.lineType !== 'item') continue;
    if (targetIds && !targetIds.has(line._id!.toString())) continue;
    line.labelReprints.push({ at: now, by: userId as unknown as Types.ObjectId });
    touched += 1;
  }

  if (touched === 0) {
    throw ApiError.badRequest('No matching garment lines to print');
  }

  await order.save();

  await AuditLog.create({
    storeId: order.storeId,
    userId,
    action: 'label_reprinted',
    entityType: 'Order',
    entityId: order._id,
    before: null,
    after: { orderRef: order.orderRef, linesTouched: touched },
  });
}

export interface MarkGarmentConditionInput {
  /** Garment line ids to flag. */
  lineIds: string[];
  condition: GarmentCondition;
  note?: string;
}

/**
 * Flags specific garments as missing or damaged (or clears back to ok) — the
 * other half of the handshake (AGENTS.md §5): the count catches "11 of 12
 * came back", this records exactly which piece and why. Audited.
 */
export async function markGarmentCondition(
  orderId: string,
  storeFilter: Record<string, unknown>,
  input: MarkGarmentConditionInput,
  userId: string,
): Promise<OrderDoc> {
  const order = await Order.findOne({ _id: orderId, ...storeFilter });
  if (!order) {
    throw ApiError.notFound('Order not found');
  }

  const targetIds = new Set(input.lineIds);
  const now = new Date();
  const flagged: string[] = [];
  for (const line of order.lines) {
    if (line.garmentSeq == null) continue;
    if (!targetIds.has(line._id!.toString())) continue;
    line.condition = input.condition;
    line.conditionNote = input.note?.trim() || null;
    line.conditionAt = now;
    line.conditionBy = userId as unknown as Types.ObjectId;
    flagged.push(line.description);
  }

  if (flagged.length === 0) {
    throw ApiError.badRequest('No matching garments to flag');
  }

  await order.save();

  await AuditLog.create({
    storeId: order.storeId,
    userId,
    action: 'garment_flagged',
    entityType: 'Order',
    entityId: order._id,
    before: null,
    after: { orderRef: order.orderRef, condition: input.condition, garments: flagged, note: input.note ?? null },
  });

  // Keep the store's feed aware of a problem the moment it's logged.
  if (input.condition !== 'ok') {
    await createAppNotification({
      storeId: order.storeId,
      type: 'order_cancelled', // reuse the "needs attention" styling; dedicated type can come later
      title: `${input.condition === 'missing' ? 'Missing' : 'Damaged'} garment · ${order.orderRef}`,
      message: `${flagged.length} piece(s): ${flagged.join(', ')}`,
      orderId: order._id,
    });
  }

  return order;
}
