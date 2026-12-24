import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

export const USER_ROLES = ['super_admin', 'store_manager', 'counter_staff', 'rider'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Fine-grained access a user holds, independent of role. A user with no stored
 * permissions falls back to their role's defaults (ROLE_DEFAULT_CAPS), so
 * existing accounts keep working with no migration. The Users screen lets an
 * authorised user tick/untick these per person.
 */
export const CAPABILITIES = [
  'manage_orders', // create / advance / edit orders, print tags
  'manage_customers', // add / edit customers
  'view_money', // revenue dashboard, reports, order money columns, collect payment
  'manage_pricelist', // edit the master price list
  'manage_stores', // create / edit stores (HQ)
  'manage_users', // the Users tab — create users + set their access
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const ALL_CAPS = [...CAPABILITIES];

/** Default capability set per role (what an account gets when it has no custom ticks). */
export const ROLE_DEFAULT_CAPS: Record<UserRole, Capability[]> = {
  super_admin: ALL_CAPS,
  store_manager: ['manage_orders', 'manage_customers', 'view_money', 'manage_users'],
  counter_staff: ['manage_orders', 'manage_customers'],
  rider: ['manage_orders'],
};

/** The capabilities a user actually has: their custom ticks, or the role defaults if none set. */
export function effectiveCaps(user: { role: UserRole; permissions?: string[] | null }): Capability[] {
  const own = (user.permissions ?? []).filter((p): p is Capability => (CAPABILITIES as readonly string[]).includes(p));
  return own.length ? own : ROLE_DEFAULT_CAPS[user.role];
}

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    /** E.164 country calling code for `phone`, e.g. "+91". Defaults to India. */
    dialCode: { type: String, trim: true, default: '+91' },
    passwordHash: { type: String, required: true, select: false },

    role: { type: String, enum: USER_ROLES, required: true },

    /** Custom access ticks; empty = fall back to the role's defaults (effectiveCaps). */
    permissions: { type: [String], enum: CAPABILITIES, default: [] },

    // Required for all roles except super_admin (HQ sees all stores).
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', default: null },

    liveLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
    },

    /**
     * Small profile photo as a data URI (bounded client-side + server-side).
     * select:false so a full list/query never drags the blob; the profile
     * endpoint opts in explicitly. The only field a store user may edit on
     * their own account — everything else is HQ-controlled.
     */
    avatarUrl: { type: String, default: null, select: false },

    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ storeId: 1, role: 1 });

userSchema.pre('validate', function preValidate() {
  if (this.role !== 'super_admin' && !this.storeId) {
    throw new Error('storeId is required for non-super_admin roles');
  }
});

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };

export const User = model('User', userSchema);
