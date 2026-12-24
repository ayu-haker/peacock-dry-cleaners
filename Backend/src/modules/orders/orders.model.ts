import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Forward-only state machine (AGENTS.md §7). Transitions are validated
 * server-side in the service layer; this enum is just the vocabulary.
 */
/**
 * Hub-and-spoke lifecycle (AGENTS.md §7): the store collects and tags, the bag
 * travels to HQ for washing, then back for the customer to collect. Store owns
 * the two ends; HQ owns the middle (the plant). Forward-only, role-gated in the
 * service layer.
 *
 *   STORE  BOOKED ─▶ SENT_TO_HQ
 *   HQ                 └▶ RECEIVED_AT_HQ ─▶ IN_PROCESS ─▶ QC ─▶ DISPATCHED_TO_STORE
 *   STORE                                                          └▶ READY_AT_STORE ─▶ DELIVERED ─▶ CLOSED
 */
export const ORDER_STATUSES = [
  'BOOKED',
  'SENT_TO_HQ',
  'RECEIVED_AT_HQ',
  'IN_PROCESS',
  'QC',
  'DISPATCHED_TO_STORE',
  'READY_AT_STORE',
  'DELIVERED',
  'CLOSED',
  'ON_HOLD',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Per-garment condition for the missing/damaged workflow (AGENTS.md §5). */
export const GARMENT_CONDITIONS = ['ok', 'missing', 'damaged'] as const;
export type GarmentCondition = (typeof GARMENT_CONDITIONS)[number];

export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * "item" = a garment/service line from the price list, gets its own barcode
 * tag. "charge" = a non-garment line (express fee, pickup/delivery,
 * minimum-order top-up — exact set is an open decision, AGENTS.md §14) so
 * extra charge types can be added without a schema change.
 */
const orderLineSchema = new Schema(
  {
    lineType: { type: String, enum: ['item', 'charge'], required: true, default: 'item' },

    priceListItemId: { type: Schema.Types.ObjectId, ref: 'PriceListItem', default: null },
    /** per-piece garment lines: the chosen size/variant, so an edit can reopen it exactly. */
    variantId: { type: Schema.Types.ObjectId, default: null },
    description: { type: String, required: true, trim: true },

    // Service/category snapshot at order creation, same reasoning as
    // price/SAC/GST below — the printed/scanned label must show the right
    // workflow even if the price list item's category changes later.
    service: { type: String, default: null },
    categoryName: { type: String, default: null },

    /** 1-based position of this garment within the order (the "3" in "3/6"); null for charge lines. */
    garmentSeq: { type: Number, default: null },
    /** Per-store lifetime counter printed as "Cn." on the label — never resets; null for charge lines. */
    continuousNumber: { type: Number, default: null },
    /** Stable identifier encoded in the barcode: {storeCode}/{FY}/{orderSeq}-{garmentSeq}. Only this goes in the barcode — everything else on the label is looked up, not encoded. */
    barcodeValue: { type: String, default: null },
    labelReprints: [
      {
        _id: false,
        at: { type: Date, required: true },
        by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      },
    ],

    qty: { type: Number, required: true, default: 1, min: 1 },
    /** Per-kg charge lines only: the billed weight (e.g. 2.5). null for garments and per-piece lines. */
    weightKg: { type: Number, default: null, min: 0 },
    /** Add-on charge lines only: the garment this extra applies to (e.g. "Shirt"); null = whole order. */
    addonForItem: { type: String, trim: true, default: null },
    /** Per-piece garment lines: how many physical pieces this item is (a "2 Pc Suit" = 2), snapshot from the price list. Default 1. */
    pieceCount: { type: Number, default: 1, min: 1 },
    /** This physical piece's name within a named set (e.g. "Choli"); null if unnamed. */
    pieceLabel: { type: String, trim: true, default: null },

    // Missing/damaged workflow — garment lines only (AGENTS.md §5). A piece lost
    // in transit or returned spoiled is flagged here so the dispute has a record.
    condition: { type: String, enum: GARMENT_CONDITIONS, default: 'ok' },
    conditionNote: { type: String, trim: true, default: null },
    conditionAt: { type: Date, default: null },
    conditionBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },

    // Barcode-scan handshake (AGENTS.md §16): when this garment was scanned at
    // HQ on the way in (receive) and on the way back out (dispatch), and by whom.
    // These are the per-garment audit trail and the idempotency guard — a piece
    // already stamped can't be counted twice for the same operation.
    receivedAtHqAt: { type: Date, default: null },
    receivedAtHqBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dispatchedAt: { type: Date, default: null },
    dispatchedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },

    // Price snapshot at order creation — never recomputed from the live
    // price list later (GUARDRAIL #3). Editing a price list entry must not
    // touch existing orders/invoices.
    unitPrice: { type: Number, required: true, min: 0 },
    sacCode: { type: String, required: true, trim: true },
    gstRate: { type: Number, required: true, min: 0, max: 100 },

    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);

const statusHistoryEntrySchema = new Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Handshake: pieces counted at this step (SENT_TO_HQ / RECEIVED_AT_HQ / DISPATCHED / READY_AT_STORE). */
    count: { type: Number, default: null },
    /** Discrepancy note, correction reason, or hold/cancel reason. */
    note: { type: String, trim: true, default: null },
    /** true when this entry is an audited backward correction, not a normal forward step. */
    corrected: { type: Boolean, default: false },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },

    /** {storeCode}/{FY}/{seq}, e.g. "NL01/25-26/000042" — gapless per store per FY. */
    orderRef: { type: String, required: true, trim: true },
    fyLabel: { type: String, required: true },
    seq: { type: Number, required: true },

    status: { type: String, enum: ORDER_STATUSES, required: true, default: 'BOOKED' },
    statusHistory: { type: [statusHistoryEntrySchema], default: [] },

    lines: { type: [orderLineSchema], default: [] },

    // Totals — all integer paise, computed from `lines` at write time.
    /** Sum of line totals before any discount. */
    subtotal: { type: Number, required: true, default: 0 },
    /** Order-level discount in paise (deducted before GST — Sec 15(3)). */
    discount: { type: Number, required: true, default: 0 },
    /** Discount as a percent of subtotal, kept for display/audit. */
    discountPct: { type: Number, required: true, default: 0 },
    discountReason: { type: String, trim: true, default: null },
    /** Net of subtotal − discount; GST is charged on this. */
    taxableValue: { type: Number, required: true, default: 0 },
    cgst: { type: Number, required: true, default: 0 },
    sgst: { type: Number, required: true, default: 0 },
    igst: { type: Number, required: true, default: 0 },
    roundOff: { type: Number, required: true, default: 0 },
    total: { type: Number, required: true, default: 0 },

    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true, default: 'unpaid' },
    amountPaid: { type: Number, required: true, default: 0 },
    upiTransactionRef: { type: String, trim: true, default: null },
    upiSubmittedAt: { type: Date, default: null },

    /** How many times the store edited this order while it was still BOOKED. */
    revisionCount: { type: Number, default: 0 },

    expectedReadyAt: { type: Date, default: null },
    /** Set once the delay watcher has raised a "this order is late" alert, so it fires only once. */
    delayNotifiedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: null },

    // Delivery Partner (Rider) Allotment
    assignedRiderId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    assignedRiderName: { type: String, trim: true, default: null },
    riderTaskType: { type: String, enum: ['pickup', 'delivery'], default: null },
    riderStatus: {
      type: String,
      enum: ['unassigned', 'assigned', 'out_for_pickup', 'picked_up', 'out_for_delivery', 'delivered'],
      default: 'unassigned',
    },
    pickupZone: { type: String, trim: true, default: null },
    pickupLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracy: { type: Number, default: null },
    },
    assignedAt: { type: Date, default: null },
    pickedUpAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

orderSchema.index({ storeId: 1, status: 1, createdAt: -1 });
// Scan lookup: find the order (and garment) holding a scanned barcode value.
orderSchema.index({ 'lines.barcodeValue': 1 });
orderSchema.index({ storeId: 1, orderRef: 1 }, { unique: true });
orderSchema.index({ customerId: 1, createdAt: -1 });
// Backs the delay-watcher scan: find still-processing orders past their ready date, not yet alerted.
orderSchema.index({ status: 1, expectedReadyAt: 1, delayNotifiedAt: 1 });
// Backs the 4-day delivery plan + its drill-down (orders due per store per day).
orderSchema.index({ storeId: 1, expectedReadyAt: 1, status: 1 });

export type OrderDoc = InferSchemaType<typeof orderSchema> & { _id: Types.ObjectId };

export const Order = model('Order', orderSchema);
