import { useRef, useState } from 'react';
import * as ordersApi from '../../../api/orders';
import type { PriceListItem, PriceVariant } from '../../../api/pricelist';

/** A per-piece line: a specific size of an item, plus how many. */
export interface PieceCartLine {
  kind: 'piece';
  key: string;
  priceListItemId: string;
  variantId: string;
  name: string;
  variantLabel: string;
  /** Paise. */
  unitPrice: number;
  qty: number;
}

export interface GarmentRow {
  typeName: string;
  qty: number;
}

/** A per-kg line: billed by weight, with a manifest of garments to barcode. */
export interface KgCartLine {
  kind: 'kg';
  key: string;
  priceListItemId: string;
  name: string;
  /** Paise per kg. */
  ratePerKg: number;
  minKg: number | null;
  weightKg: number;
  garments: GarmentRow[];
}

export type CartLine = PieceCartLine | KgCartLine;

/** An extra chargeable line (stain/defect handling, express care) on the order. */
export interface AddonLine {
  key: string;
  name: string;
  /** Integer paise. */
  pricePaise: number;
  /** Which garment this add-on is for (e.g. "Shirt"); empty = whole order. */
  forItem?: string;
}

let addonKeySeq = 0;

/** Rebuild the editable cart + add-ons from a saved order's lines (for editing). */
export function reconstructCart(order: ordersApi.Order): { cart: CartLine[]; addons: AddonLine[] } {
  const cart: CartLine[] = [];
  // Per-kg: a weight charge line + its ₹0 tracking garments (same item id).
  for (const l of order.lines) {
    if (l.lineType === 'charge' && l.weightKg != null && l.priceListItemId) {
      const garments: GarmentRow[] = [];
      for (const g of order.lines) {
        if (g.lineType === 'item' && (g.lineTotal ?? 0) === 0 && g.garmentSeq != null && g.priceListItemId === l.priceListItemId) {
          const ex = garments.find((x) => x.typeName === g.description);
          if (ex) ex.qty += g.qty;
          else garments.push({ typeName: g.description, qty: g.qty });
        }
      }
      cart.push({
        kind: 'kg',
        key: `kg:${l.priceListItemId}`,
        priceListItemId: l.priceListItemId,
        name: l.description.split(' - ')[0],
        ratePerKg: l.weightKg > 0 ? Math.round(l.lineTotal / l.weightKg) : 0,
        minKg: null,
        weightKg: l.weightKg,
        garments,
      });
    }
  }
  // Per-piece: priced item lines (one per set), grouped by item + size.
  const pieces = new Map<string, PieceCartLine>();
  for (const l of order.lines) {
    if (l.lineType === 'charge' || (l.lineTotal ?? 0) <= 0 || l.weightKg != null || !l.priceListItemId) continue;
    const variantId = l.variantId ?? '';
    const key = `piece:${l.priceListItemId}:${variantId}`;
    const existing = pieces.get(key);
    if (existing) {
      existing.qty += 1;
      continue;
    }
    const parts = l.description.split(' - ');
    pieces.set(key, {
      kind: 'piece',
      key,
      priceListItemId: l.priceListItemId,
      variantId,
      name: parts.length > 1 ? parts.slice(0, -1).join(' - ') : l.description,
      variantLabel: parts.length > 1 ? parts[parts.length - 1] : '',
      unitPrice: l.unitPrice,
      qty: 1,
    });
  }
  cart.push(...pieces.values());
  const addons: AddonLine[] = order.lines
    .filter((l) => l.service === 'addon')
    .map((l) => {
      addonKeySeq += 1;
      return { key: `addon:${addonKeySeq}`, name: l.description, pricePaise: l.lineTotal, forItem: l.addonForItem ?? undefined };
    });
  return { cart, addons };
}

function lineCharge(line: CartLine): number {
  return line.kind === 'piece' ? line.unitPrice * line.qty : Math.round(line.weightKg * line.ratePerKg);
}

function linePieces(line: CartLine): number {
  return line.kind === 'piece' ? line.qty : line.garments.reduce((n, g) => n + g.qty, 0);
}

export function useOrderBuilder(
  customerId: string,
  edit?: { orderId: string; initial: { cart: CartLine[]; addons: AddonLine[] } },
) {
  const [cart, setCart] = useState<CartLine[]>(() => edit?.initial.cart ?? []);
  const [addons, setAddons] = useState<AddonLine[]>(() => edit?.initial.addons ?? []);
  // One idempotency key for the current order intent: reused across retries of the
  // same cart (so a double-tap / lost-response retry can't create two orders),
  // rotated after a successful submit.
  const idempotencyKeyRef = useRef<string | null>(null);
  if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();

  function addAddon(preset?: { name?: string; pricePaise?: number }) {
    addonKeySeq += 1;
    setAddons((prev) => [
      ...prev,
      { key: `addon:${addonKeySeq}`, name: preset?.name ?? '', pricePaise: preset?.pricePaise ?? 0 },
    ]);
  }
  function updateAddon(key: string, patch: Partial<Omit<AddonLine, 'key'>>) {
    setAddons((prev) => prev.map((a) => (a.key === key ? { ...a, ...patch } : a)));
  }
  function removeAddon(key: string) {
    setAddons((prev) => prev.filter((a) => a.key !== key));
  }

  /** Add a per-piece item at a chosen variant (bumps qty if already in the cart). */
  function addPiece(item: PriceListItem, variant: PriceVariant) {
    const key = `piece:${item._id}:${variant._id}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing && existing.kind === 'piece') {
        return prev.map((l) => (l.key === key && l.kind === 'piece' ? { ...l, qty: l.qty + 1 } : l));
      }
      const label = variant.label.toLowerCase() === 'standard' ? '' : variant.label;
      return [
        ...prev,
        {
          kind: 'piece',
          key,
          priceListItemId: item._id,
          variantId: variant._id,
          name: item.name,
          variantLabel: label,
          unitPrice: variant.pricePaise,
          qty: 1,
        },
      ];
    });
  }

  /** Add (or focus) a per-kg line. One line per per-kg item. */
  function addKg(item: PriceListItem) {
    const key = `kg:${item._id}`;
    setCart((prev) => {
      if (prev.some((l) => l.key === key)) return prev;
      return [
        ...prev,
        {
          kind: 'kg',
          key,
          priceListItemId: item._id,
          name: item.name,
          ratePerKg: item.ratePerKg ?? 0,
          minKg: item.minKg,
          weightKg: 0,
          garments: [],
        },
      ];
    });
  }

  function setPieceQty(key: string, qty: number) {
    if (qty <= 0) {
      setCart((prev) => prev.filter((l) => l.key !== key));
      return;
    }
    setCart((prev) => prev.map((l) => (l.key === key && l.kind === 'piece' ? { ...l, qty } : l)));
  }

  function setWeight(key: string, weightKg: number) {
    setCart((prev) => prev.map((l) => (l.key === key && l.kind === 'kg' ? { ...l, weightKg } : l)));
  }

  function setGarments(key: string, garments: GarmentRow[]) {
    setCart((prev) => prev.map((l) => (l.key === key && l.kind === 'kg' ? { ...l, garments } : l)));
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }

  const addonTotal = addons.reduce((sum, a) => sum + (a.pricePaise > 0 ? a.pricePaise : 0), 0);
  const subtotal = cart.reduce((sum, l) => sum + lineCharge(l), 0) + addonTotal;
  const totalPieces = cart.reduce((sum, l) => sum + linePieces(l), 0);

  // Distinct garments in the cart — the "For" options when tagging an add-on to a cloth.
  const garmentOptions = Array.from(
    new Set(
      cart.flatMap((l) =>
        l.kind === 'piece'
          ? [l.variantLabel ? `${l.name} - ${l.variantLabel}` : l.name]
          : l.garments.map((g) => g.typeName),
      ),
    ),
  );

  /** Human-readable reason the cart can't be submitted yet, or null if it's valid. */
  function validate(): string | null {
    if (cart.length === 0) return 'Add at least one item.';
    for (const line of cart) {
      if (line.kind === 'kg') {
        if (line.weightKg <= 0) return `Enter the weight for ${line.name}.`;
        if (linePieces(line) < 1) return `List at least one garment for ${line.name}.`;
        if (line.garments.some((g) => !g.typeName.trim())) return 'Every garment needs a name.';
      }
    }
    return null;
  }

  async function submitOrder(opts: {
    discountPct?: number;
    discountReason?: string;
    advanceAmount?: number;
    advanceMethod?: 'cash' | 'upi';
    expectedReadyAt?: string;
    notes?: string;
  }): Promise<ordersApi.Order> {
    const lines: ordersApi.CreateOrderLineInput[] = cart.map((l) =>
      l.kind === 'piece'
        ? // Omit an empty variantId (orders booked before variantId was stored) so the
          // server falls back to the first size instead of failing isMongoId validation.
          { priceListItemId: l.priceListItemId, variantId: l.variantId || undefined, qty: l.qty }
        : {
            priceListItemId: l.priceListItemId,
            weightKg: l.weightKg,
            garments: l.garments.map((g) => ({ typeName: g.typeName.trim(), qty: g.qty })),
          },
    );
    const addonPayload = addons
      .map((a) => ({ name: a.name.trim(), pricePaise: Math.round(a.pricePaise), forItem: a.forItem?.trim() || undefined }))
      .filter((a) => a.name && a.pricePaise > 0);
    if (edit) return ordersApi.editOrder(edit.orderId, { lines, addons: addonPayload, ...opts });
    const order = await ordersApi.createOrder(
      { customerId, lines, addons: addonPayload, ...opts },
      idempotencyKeyRef.current ?? undefined,
    );
    idempotencyKeyRef.current = crypto.randomUUID(); // rotate for the next order
    return order;
  }

  return {
    cart,
    addPiece,
    addKg,
    setPieceQty,
    setWeight,
    setGarments,
    removeLine,
    addons,
    addAddon,
    updateAddon,
    removeAddon,
    garmentOptions,
    subtotal,
    totalPieces,
    validate,
    submitOrder,
  };
}
