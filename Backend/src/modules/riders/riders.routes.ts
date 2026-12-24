import { Router, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/ApiError';
import { User } from '../users/users.model';
import argon2 from 'argon2';
import { hashPassword } from '../users/users.service';
import { Store } from '../stores/stores.model';
import { Order } from '../orders/orders.model';
import { issueOtp, verifyOtp } from '../../utils/otpStore';
import { billToken } from '../../utils/billToken';
import { buildWhatsappOrderMessage } from '../../utils/whatsappBill';

const router = Router();
const riderAuthLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please try again in a few minutes.' },
});

function requireManagerOrStaff(req: Request): void {
  if (!req.user) throw ApiError.unauthorized('Authentication required');
  if (req.user.role === 'rider') {
    throw ApiError.forbidden('Riders are not permitted to perform dispatch or management actions.');
  }
}

const DEFAULT_LUCKNOW_RIDERS = [
  { name: 'Rajesh Kumar (Gomti Nagar)', phone: '+919839011223', email: 'rajesh.rider@peacockdrycleaning.in' },
  { name: 'Amit Verma (Hazratganj)', phone: '+919839044556', email: 'amit.rider@peacockdrycleaning.in' },
  { name: 'Suresh Yadav (All Lucknow)', phone: '+919839077889', email: 'suresh.rider@peacockdrycleaning.in' },
];

async function ensureDefaultRiders(): Promise<void> {
  const count = await User.countDocuments({ role: 'rider' });
  if (count > 0) return;

  const hqStore = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
  if (!hqStore) return;

  const passwordHash = await hashPassword('PeacockRider@123');
  for (const r of DEFAULT_LUCKNOW_RIDERS) {
    const exists = await User.findOne({ email: r.email }).lean();
    if (!exists) {
      await User.create({
        name: r.name,
        email: r.email,
        phone: r.phone,
        passwordHash,
        role: 'rider',
        storeId: hqStore._id,
        isActive: true,
      });
    }
  }
}

async function findRiderByPhone(digits: string, withPassword = false) {
  const query = User.find({ role: 'rider', isActive: true });
  if (withPassword) query.select('+passwordHash');
  const riders = await query;
  return riders.find((r) => r.phone.replace(/\D/g, '').slice(-10) === digits) || null;
}

router.post(
  '/send-otp',
  riderAuthLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    await ensureDefaultRiders();
    const digits = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      throw ApiError.badRequest('Please enter a valid 10-digit rider mobile number.');
    }

    const rider = await findRiderByPhone(digits, false);
    if (!rider) {
      throw ApiError.notFound('Rider phone number not registered. Ask Admin to add you first.');
    }

    const otp = issueOtp('rider', digits);
    res.json({
      success: true,
      data: {
        riderName: rider.name,
        ...(env.nodeEnv !== 'production' ? { devOtp: otp } : {}),
      },
    });
  }),
);

router.post(
  '/verify-otp',
  riderAuthLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const digits = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    const otp = String(req.body?.otp ?? '').trim();
    if (digits.length !== 10 || otp.length !== 4) {
      throw ApiError.badRequest('10-digit phone number and 4-digit OTP are required.');
    }

    const check = verifyOtp('rider', digits, otp);
    if (!check.ok) {
      throw ApiError.unauthorized(check.reason || 'Invalid OTP');
    }

    const rider = await findRiderByPhone(digits, false);
    if (!rider) throw ApiError.notFound('Rider not found');

    const token = jwt.sign(
      { id: rider._id.toString(), role: rider.role, storeId: rider.storeId ? rider.storeId.toString() : null },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] },
    );

    res.cookie(env.cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      data: {
        user: {
          id: rider._id,
          name: rider.name,
          email: rider.email,
          role: rider.role,
          storeId: rider.storeId,
        },
      },
    });
  }),
);

router.post(
  '/login',
  riderAuthLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    await ensureDefaultRiders();
    const digits = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    const password = String(req.body?.password ?? '');
    if (digits.length !== 10 || !password) {
      throw ApiError.badRequest('10-digit phone number and password are required.');
    }

    const rider = await findRiderByPhone(digits, true);

    if (!rider || !(await argon2.verify(rider.passwordHash, password))) {
      throw ApiError.unauthorized('Invalid rider phone number or password.');
    }

    const token = jwt.sign(
      { id: rider._id.toString(), role: rider.role, storeId: rider.storeId ? rider.storeId.toString() : null },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] },
    );

    res.cookie(env.cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      data: {
        user: {
          id: rider._id,
          name: rider.name,
          email: rider.email,
          role: rider.role,
          storeId: rider.storeId,
        },
      },
    });
  }),
);

router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    requireManagerOrStaff(req);
    await ensureDefaultRiders();
    const riders = await User.find({ role: 'rider', isActive: true })
      .select('_id name email phone storeId liveLocation')
      .sort({ name: 1 })
      .lean();

    const activeCounts = await Order.aggregate<{ _id: string; active: number; completed: number }>([
      { $match: { assignedRiderId: { $ne: null } } },
      {
        $group: {
          _id: { $toString: '$assignedRiderId' },
          active: {
            $sum: {
              $cond: [{ $in: ['$riderStatus', ['assigned', 'out_for_pickup', 'picked_up', 'out_for_delivery']] }, 1, 0],
            },
          },
          completed: { $sum: { $cond: [{ $eq: ['$riderStatus', 'delivered'] }, 1, 0] } },
        },
      },
    ]);

    const countMap = new Map(activeCounts.map((c) => [c._id, c]));
    const data = riders.map((r) => {
      const stats = countMap.get(r._id.toString()) ?? { active: 0, completed: 0 };
      return { ...r, activeTasks: stats.active, completedTasks: stats.completed };
    });

    res.json({ success: true, data: { riders: data } });
  }),
);

router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user || (req.user.role !== 'super_admin' && req.user.role !== 'store_manager')) {
      throw ApiError.forbidden('Only admins or store managers can add delivery partners.');
    }
    const name = String(req.body?.name ?? '').trim().slice(0, 80);
    const digits = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    const phone = digits.length === 10 ? `+91${digits}` : String(req.body?.phone ?? '').trim().slice(0, 15);
    const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 120);
    const password = String(req.body?.password ?? 'PeacockRider@123');
    if (!name || digits.length !== 10 || !email) {
      throw ApiError.badRequest('Name, 10-digit phone number, and email are required.');
    }

    const hqStore = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
    if (!hqStore) throw ApiError.badRequest('Store not found.');

    const passwordHash = await hashPassword(password);
    const rider = await User.create({
      name,
      phone,
      email,
      passwordHash,
      role: 'rider',
      storeId: hqStore._id,
      isActive: true,
    });

    res.status(201).json({
      success: true,
      data: {
        rider: {
          _id: rider._id,
          name: rider.name,
          email: rider.email,
          phone: rider.phone,
          activeTasks: 0,
          completedTasks: 0,
        },
      },
    });
  }),
);

router.get(
  '/tasks',
  asyncHandler(async (req: Request, res: Response) => {
    const riderId = typeof req.query.riderId === 'string' ? req.query.riderId : undefined;
    const riderStatus = typeof req.query.riderStatus === 'string' ? req.query.riderStatus : undefined;

    const filter: Record<string, unknown> = {};
    if (req.user?.role === 'rider') {
      filter.assignedRiderId = req.user.id;
    } else if (riderId && riderId !== 'all') {
      filter.assignedRiderId = riderId === 'unassigned' ? null : riderId;
    }
    if (riderStatus && riderStatus !== 'all') {
      filter.riderStatus = riderStatus;
    }

    const [hqStore, orders] = await Promise.all([
      Store.findOne({ isHeadquarters: true }).select('upiId helplinePhone').lean(),
      Order.find(filter)
        .populate('customerId', 'name phone address city pincode location')
        .sort({ createdAt: -1 })
        .limit(60)
        .lean(),
    ]);

    const origin = req.headers.origin || undefined;
    const data = orders.map((o) => {
      const cust = o.customerId as unknown as {
        name?: string;
        phone?: string;
        location?: { lat?: number | null; lng?: number | null; accuracy?: number | null };
      } | null;
      const effectivePickupLocation =
        o.pickupLocation?.lat && o.pickupLocation?.lng
          ? o.pickupLocation
          : cust?.location?.lat && cust?.location?.lng
            ? { lat: cust.location.lat, lng: cust.location.lng, accuracy: cust.location.accuracy ?? null }
            : undefined;
      const wp = buildWhatsappOrderMessage({
        orderId: o._id.toString(),
        orderRef: o.orderRef,
        customerName: cust?.name || 'Customer',
        customerPhone: cust?.phone || '',
        lines: o.lines || [],
        totalPaise: o.total || 0,
        amountPaidPaise: o.amountPaid || 0,
        paymentStatus: o.paymentStatus,
        expectedReadyAt: o.expectedReadyAt,
        billToken: billToken(o._id.toString()),
        baseUrl: typeof origin === 'string' ? origin : undefined,
        upiId: hqStore?.upiId || undefined,
        helpline: hqStore?.helplinePhone || undefined,
      });
      return {
        ...o,
        pickupLocation: effectivePickupLocation ?? o.pickupLocation,
        riderStatus: o.riderStatus || 'unassigned',
        whatsappMessage: wp.message,
        whatsappUrl: wp.whatsappUrl,
      };
    });

    res.json({ success: true, data: { orders: data } });
  }),
);

router.post(
  '/location',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required');
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const accuracy = Number(req.body?.accuracy);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw ApiError.badRequest('Valid lat and lng are required.');
    }

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      {
        $set: {
          liveLocation: {
            lat,
            lng,
            accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
            updatedAt: new Date(),
          },
        },
      },
      { new: true },
    )
      .select('_id name liveLocation')
      .lean();

    res.json({ success: true, data: { rider: updated } });
  }),
);

router.post(
  '/allot',
  asyncHandler(async (req: Request, res: Response) => {
    requireManagerOrStaff(req);
    const { orderId, riderId, taskType, pickupZone } = req.body as {
      orderId?: string;
      riderId?: string;
      taskType?: 'pickup' | 'delivery';
      pickupZone?: string;
    };
    if (!orderId || !riderId || !mongoose.isValidObjectId(orderId) || !mongoose.isValidObjectId(riderId)) {
      throw ApiError.badRequest('Valid orderId and riderId are required.');
    }

    const [order, rider] = await Promise.all([
      Order.findById(orderId),
      User.findOne({ _id: riderId, role: 'rider' }).lean(),
    ]);
    if (!order) throw ApiError.notFound('Order not found');
    if (!rider) throw ApiError.notFound('Delivery partner not found');

    order.assignedRiderId = rider._id;
    order.assignedRiderName = rider.name;
    order.riderTaskType = taskType || 'pickup';
    order.riderStatus = 'assigned';
    order.assignedAt = new Date();
    if (pickupZone) order.pickupZone = pickupZone;

    await order.save();
    res.json({ success: true, data: { order } });
  }),
);

router.patch(
  '/tasks/:orderId/progress',
  asyncHandler(async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      throw ApiError.badRequest('Invalid orderId.');
    }
    const { riderStatus, note } = req.body as {
      riderStatus?: 'out_for_pickup' | 'picked_up' | 'out_for_delivery' | 'delivered';
      note?: string;
    };
    const allowed = ['out_for_pickup', 'picked_up', 'out_for_delivery', 'delivered'];
    if (!riderStatus || !allowed.includes(riderStatus)) {
      throw ApiError.badRequest('Valid riderStatus is required.');
    }

    const order = await Order.findById(req.params.orderId);
    if (!order) throw ApiError.notFound('Order not found');

    if (req.user?.role === 'rider' && order.assignedRiderId?.toString() !== req.user.id) {
      throw ApiError.forbidden('You can only update orders assigned to you.');
    }

    order.riderStatus = riderStatus;
    if (riderStatus === 'picked_up') order.pickedUpAt = new Date();
    if (riderStatus === 'delivered') {
      order.deliveredAt = new Date();
      if (order.status === 'READY_AT_STORE') {
        order.status = 'DELIVERED';
      }
    }
    if (note && note.trim()) {
      order.notes = order.notes ? `${order.notes} | Rider: ${note.trim()}` : `Rider: ${note.trim()}`;
    }

    await order.save();
    res.json({ success: true, data: { order } });
  }),
);

export default router;
