import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Add-ons are extra, chargeable handling a counter adds to an order — stain
 * removal, a defect/colour-bleed warning, express care, etc. (AGENTS.md §5).
 * A 'global' add-on is defined by HQ and offered to every store; a 'store'
 * add-on belongs to the one store that created it. The catalog only holds the
 * name + default price — the actual charge is snapshotted onto the order line
 * at creation, so editing or deleting a catalog entry never touches past bills.
 */
export const ADDON_SCOPES = ['global', 'store'] as const;
export type AddonScope = (typeof ADDON_SCOPES)[number];

const addonSchema = new Schema(
  {
    scope: { type: String, enum: ADDON_SCOPES, required: true },
    /** Owning store for scope 'store'; null for a global (HQ) add-on. */
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', default: null },
    name: { type: String, required: true, trim: true },
    /** Default charge in integer paise (editable per order). */
    pricePaise: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// A store's pick list = all global add-ons + its own. This index backs that read.
addonSchema.index({ scope: 1, storeId: 1, active: 1 });

export type AddonDoc = InferSchemaType<typeof addonSchema> & { _id: Types.ObjectId };

export const Addon = model('Addon', addonSchema);
