import { Schema, model } from 'mongoose';

/**
 * Gapless sequence generator. Never use countDocuments() to mint a number —
 * concurrent requests race and produce gaps/duplicates. See GUARDRAIL #1.
 *
 * Keys in use:
 *   order:{storeId}:{FY}     e.g. order:66f1a2...:25-26
 *   invoice:{gstin}:{FY}     e.g. invoice:27ABCDE1234F1Z5:25-26
 *   garment:{storeId}        the "Cn." on a garment label — never resets,
 *                            starts at 1 per store (not per order/FY).
 *   customer:{storeId}       customer code suffix — never resets, starts
 *                            at 1 per store.
 */
interface CounterDoc {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, collection: 'counters' },
);

const Counter = model<CounterDoc>('Counter', counterSchema);

export async function nextSequence(key: string): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  ).lean();

  if (!doc) {
    throw new Error(`[counter] failed to allocate sequence for key "${key}"`);
  }

  return doc.seq;
}

export function orderCounterKey(storeId: string, fyLabel: string): string {
  return `order:${storeId}:${fyLabel}`;
}

export function invoiceCounterKey(gstin: string, fyLabel: string): string {
  return `invoice:${gstin}:${fyLabel}`;
}

export function garmentCounterKey(storeId: string): string {
  return `garment:${storeId}`;
}

export function customerCounterKey(storeId: string): string {
  return `customer:${storeId}`;
}

export function expenseCounterKey(storeId: string): string {
  return `expense:${storeId}`;
}
