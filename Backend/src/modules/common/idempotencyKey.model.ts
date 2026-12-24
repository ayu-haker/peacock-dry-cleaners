import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Backing store for the opt-in `Idempotency-Key` header (see
 * middlewares/idempotency.ts). The unique `key` lets the first request claim a
 * slot; a replay with the same key returns the cached 2xx response instead of
 * repeating the action. Entries self-expire via a TTL index so the collection
 * never grows unbounded.
 */
const idempotencyKeySchema = new Schema(
  {
    /** Scoped: `${userId}:${method}:${path}:${clientKey}`. */
    key: { type: String, required: true, unique: true },
    status: { type: String, enum: ['pending', 'done'], required: true, default: 'pending' },
    statusCode: { type: Number, default: null },
    /** Cached successful response body, replayed verbatim. */
    body: { type: Schema.Types.Mixed, default: null },
    // TTL: a claim lives 24h, then Mongo reaps it. Long enough to absorb retries,
    // short enough that the collection stays tiny.
    createdAt: { type: Date, default: () => new Date(), expires: 60 * 60 * 24 },
  },
  { versionKey: false },
);

export type IdempotencyKeyDoc = InferSchemaType<typeof idempotencyKeySchema> & { _id: Types.ObjectId };

export const IdempotencyKey = model('IdempotencyKey', idempotencyKeySchema);
