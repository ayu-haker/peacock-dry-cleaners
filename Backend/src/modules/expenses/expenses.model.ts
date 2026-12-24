import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Preset expense items offered in the dropdown. The server does NOT constrain
 * itemName to this list — the form also lets a user type a short custom label
 * ("Others") — so this is a shared reference for the UI, not a DB enum. The
 * stored itemName is just a trimmed, length-capped string (see validation).
 */
export const EXPENSE_ITEMS = [
  'Rentals',
  'Electricity Charges',
  'Water Charges',
  'Manpower Cost',
  'Cost Of Detergent',
  'Royalty',
  'Packaging Cost',
  'Courier Charges',
  'Logistic Cost',
  'Local Level Marketing',
  'Tea',
  'Snacks',
  'Others',
] as const;

const expenseSchema = new Schema(
  {
    // Tenant — always the actor's own centre (store users: their store; HQ: the
    // HQ / plant store). Set server-side from the session, never from the client.
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },

    /** Human-friendly running id per store (gapless), shown as "ID" in the report. */
    seq: { type: Number, required: true },

    /** Expense item label — a preset or a short custom one; length-capped in validation. */
    itemName: { type: String, required: true, trim: true },

    /** Amount in integer paise (GUARDRAIL #2 — never a float rupee value). */
    valuePaise: { type: Number, required: true, min: 0 },

    notes: { type: String, trim: true, default: null },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

expenseSchema.index({ storeId: 1, createdAt: -1 });

export type ExpenseDoc = InferSchemaType<typeof expenseSchema> & { _id: Types.ObjectId };

export const Expense = model('Expense', expenseSchema);
