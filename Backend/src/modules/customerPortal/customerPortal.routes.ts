import { Router, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { DateTime } from 'luxon';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/ApiError';
import { Store } from '../stores/stores.model';
import { Customer } from '../customers/customers.model';
import { User } from '../users/users.model';
import { PriceListCategory } from '../pricelist/pricelistCategory.model';
import { PriceListItem } from '../pricelist/pricelistItem.model';
import { Order } from '../orders/orders.model';
import { nextSequence } from '../../utils/counter';
import { billToken } from '../../utils/billToken';
import { issueOtp, verifyOtp } from '../../utils/otpStore';
import { buildWhatsappOrderMessage } from '../../utils/whatsappBill';

const router = Router();
const CUSTOMER_COOKIE = 'peacock_customer_session';
const ALLOWED_POCKETS = new Set(['Kursi Road / Tedhi Pulia', 'Gomti Nagar', 'Hazratganj']);

const customerOtpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many OTP requests. Please wait a few minutes.' },
});

interface CustomerTokenPayload {
  customerId: string;
  storeId: string;
  phone: string;
}

function getCustomerSession(req: Request): CustomerTokenPayload | null {
  const token = req.cookies?.[CUSTOMER_COOKIE] as string | undefined;
  if (!token) return null;
  try {
    return jwt.verify(token, env.jwtSecret) as CustomerTokenPayload;
  } catch {
    return null;
  }
}

function parseLocation(input: unknown): { lat: number; lng: number; accuracy: number | null } | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  const acc = Number(obj.accuracy);
  return { lat, lng, accuracy: Number.isFinite(acc) ? Math.round(acc) : null };
}

router.post(
  '/send-otp',
  customerOtpLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const rawPhone = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    if (rawPhone.length !== 10) {
      throw ApiError.badRequest('Please enter a valid 10-digit mobile number.');
    }

    const hqStore = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
    if (!hqStore) throw ApiError.badRequest('Store is not configured yet.');

    const existing = await Customer.findOne({ storeId: hqStore._id, phone: rawPhone }).lean();
    const otp = issueOtp('customer', rawPhone);

    res.json({
      success: true,
      data: {
        isNewCustomer: !existing,
        ...(env.nodeEnv !== 'production' ? { devOtp: otp } : {}),
      },
    });
  }),
);

router.post(
  '/verify-otp',
  customerOtpLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const rawPhone = String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10);
    const otp = String(req.body?.otp ?? '').trim();
    if (rawPhone.length !== 10 || otp.length !== 4) {
      throw ApiError.badRequest('10-digit mobile number and 4-digit OTP are required.');
    }

    const check = verifyOtp('customer', rawPhone, otp);
    if (!check.ok) {
      throw ApiError.unauthorized(check.reason || 'Invalid OTP');
    }

    const hqStore = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
    if (!hqStore) throw ApiError.badRequest('Store is not configured yet.');

    const loc = parseLocation(req.body?.location);
    let customer = await Customer.findOne({ storeId: hqStore._id, phone: rawPhone });

    if (!customer) {
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        throw ApiError.badRequest('Full name is required to complete registration.');
      }
      const adminUser = (await User.findOne({ role: 'super_admin' }).lean()) ?? (await User.findOne().lean());
      if (!adminUser) throw ApiError.badRequest('System admin not found.');

      const seq = await nextSequence(`customer:${hqStore._id.toString()}`);
      const customerCode = `${hqStore.code}-C${String(seq).padStart(5, '0')}`;
      const locality = String(req.body?.locality ?? 'Kursi Road / Tedhi Pulia').trim();
      const address = String(req.body?.address ?? locality).trim();
      const pincode = locality.toLowerCase().includes('hazratganj')
        ? '226001'
        : locality.toLowerCase().includes('gomti')
          ? '226010'
          : '226021';

      customer = await Customer.create({
        storeId: hqStore._id,
        customerCode,
        name,
        phone: rawPhone,
        dialCode: '+91',
        address,
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode,
        location: loc ? { ...loc, capturedAt: new Date() } : undefined,
        source: 'walk_in',
        createdBy: adminUser._id,
      });
    } else if (loc) {
      customer.location = { ...loc, capturedAt: new Date() };
      await customer.save();
    }

    const token = jwt.sign(
      {
        customerId: customer._id.toString(),
        storeId: hqStore._id.toString(),
        phone: customer.phone,
      } satisfies CustomerTokenPayload,
      env.jwtSecret,
      { expiresIn: '7d' },
    );

    res.cookie(CUSTOMER_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      data: {
        customer: {
          id: customer._id,
          customerCode: customer.customerCode,
          name: customer.name,
          phone: customer.phone,
          address: customer.address,
          city: customer.city,
          pincode: customer.pincode,
          location: customer.location,
          walletBalance: customer.walletBalance,
        },
      },
    });
  }),
);

router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie(CUSTOMER_COOKIE);
  res.json({ success: true });
});

router.get(
  '/me',
  asyncHandler(async (req: Request, res: Response) => {
    const session = getCustomerSession(req);
    if (!session) throw ApiError.unauthorized('Customer login required');

    const customer = await Customer.findById(session.customerId).lean();
    if (!customer) throw ApiError.unauthorized('Customer not found');

    res.json({
      success: true,
      data: {
        customer: {
          id: customer._id,
          customerCode: customer.customerCode,
          name: customer.name,
          phone: customer.phone,
          address: customer.address,
          city: customer.city,
          pincode: customer.pincode,
          location: customer.location,
          walletBalance: customer.walletBalance,
        },
      },
    });
  }),
);

router.get(
  '/pricelist',
  asyncHandler(async (_req: Request, res: Response) => {
    const [categories, rawItems] = await Promise.all([
      PriceListCategory.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
      PriceListItem.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    ]);
    const items = rawItems.map((p) => {
      const rate =
        p.pricingMode === 'per_kg'
          ? ((p as unknown as { ratePerKg?: number }).ratePerKg ?? 0)
          : (p.variants?.[0]?.pricePaise ?? 0);
      const unit = p.pricingMode === 'per_kg' ? 'kg' : 'pc';
      return {
        _id: p._id,
        categoryId: p.categoryId,
        name: p.name,
        unit,
        rate,
      };
    });
    res.json({ success: true, data: { categories, items } });
  }),
);

router.get(
  '/upi-config',
  asyncHandler(async (_req: Request, res: Response) => {
    const hq = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
    res.json({
      success: true,
      data: {
        upiId: hq?.upiId || 'namastelondonts4@okaxis',
        upiPayeeName: hq?.upiPayeeName || 'Peacock Dry Cleaners',
        helplinePhone: hq?.helplinePhone || '7234081371',
      },
    });
  }),
);

router.get(
  '/orders',
  asyncHandler(async (req: Request, res: Response) => {
    const session = getCustomerSession(req);
    if (!session) throw ApiError.unauthorized('Customer login required');

    const [customer, hqStore, orders] = await Promise.all([
      Customer.findById(session.customerId).select('name phone').lean(),
      Store.findById(session.storeId).select('upiId upiPayeeName helplinePhone').lean(),
      Order.find({ customerId: session.customerId })
        .populate('assignedRiderId', 'name phone liveLocation')
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
    ]);

    const origin = req.headers.origin || undefined;
    const data = orders.map((o) => {
      const token = billToken(o._id.toString());
      const riderObj = o.assignedRiderId as unknown as
        | {
            _id: string;
            name: string;
            phone: string;
            liveLocation?: { lat: number | null; lng: number | null; accuracy?: number | null; updatedAt?: Date | null };
          }
        | null;
      const wp = buildWhatsappOrderMessage({
        orderId: o._id.toString(),
        orderRef: o.orderRef,
        customerName: customer?.name || 'Customer',
        customerPhone: customer?.phone || session.phone,
        lines: o.lines || [],
        totalPaise: o.total || 0,
        amountPaidPaise: o.amountPaid || 0,
        paymentStatus: o.paymentStatus,
        expectedReadyAt: o.expectedReadyAt,
        billToken: token,
        baseUrl: typeof origin === 'string' ? origin : undefined,
        upiId: hqStore?.upiId || undefined,
        helpline: hqStore?.helplinePhone || undefined,
      });
      return {
        ...o,
        assignedRider: riderObj
          ? {
              name: riderObj.name,
              phone: riderObj.phone,
              liveLocation: riderObj.liveLocation ?? null,
            }
          : null,
        billToken: token,
        whatsappMessage: wp.message,
        whatsappUrl: wp.whatsappUrl,
      };
    });

    res.json({ success: true, data: { orders: data } });
  }),
);

router.post(
  '/orders',
  asyncHandler(async (req: Request, res: Response) => {
    const session = getCustomerSession(req);
    if (!session) throw ApiError.unauthorized('Customer login required');

    const [customer, hqStore, adminUser] = await Promise.all([
      Customer.findById(session.customerId),
      Store.findById(session.storeId).lean(),
      User.findOne({ role: 'super_admin' }).lean() ?? User.findOne().lean(),
    ]);
    if (!customer || !hqStore || !adminUser) {
      throw ApiError.badRequest('Unable to create pickup booking.');
    }

    const rawPocket = String(req.body?.pocket ?? 'Kursi Road / Tedhi Pulia').trim();
    const pocket = ALLOWED_POCKETS.has(rawPocket) ? rawPocket : 'Kursi Road / Tedhi Pulia';
    const pickupSlot = String(req.body?.pickupSlot ?? 'Morning (8:00 AM - 11:00 AM)').trim().slice(0, 60);
    const pickupDate = String(req.body?.pickupDate ?? DateTime.now().setZone('Asia/Kolkata').toISODate()).trim().slice(0, 10);
    const address = String(req.body?.address ?? customer.address ?? pocket).trim().slice(0, 250);
    const notes = String(req.body?.notes ?? '').trim().slice(0, 300);
    const loc = parseLocation(req.body?.location) ?? (customer.location?.lat && customer.location?.lng ? {
      lat: customer.location.lat,
      lng: customer.location.lng,
      accuracy: customer.location.accuracy ?? null,
    } : null);

    if (loc) {
      customer.location = { ...loc, capturedAt: new Date() };
      if (address) customer.address = address;
      await customer.save();
    }

    const seq = await nextSequence(`order:${hqStore._id.toString()}`);
    const fyLabel = '26-27';
    const orderRef = `${hqStore.code}/${fyLabel}/${String(seq).padStart(6, '0')}`;
    const expectedReadyAt = DateTime.fromISO(pickupDate, { zone: 'Asia/Kolkata' }).plus({ hours: 60 }).toJSDate();

    const rawItems = Array.isArray(req.body?.items)
      ? (req.body.items as Array<{ itemId?: string; qty?: number }>).slice(0, 50)
      : [];
    const validIds = rawItems
      .map((i) => i.itemId)
      .filter((id): id is string => Boolean(id) && mongoose.isValidObjectId(id));
    const dbPriceItems = validIds.length
      ? await PriceListItem.find({ _id: { $in: validIds } }).populate('categoryId', 'name service').lean()
      : [];
    const priceMap = new Map(dbPriceItems.map((p) => [p._id.toString(), p]));

    const lines: Array<{
      lineType: 'item';
      priceListItemId: unknown;
      description: string;
      service: string | null;
      categoryName: string | null;
      qty: number;
      unitPrice: number;
      sacCode: string;
      gstRate: number;
      lineTotal: number;
    }> = [];

    for (const entry of rawItems) {
      const qty = Math.floor(Number(entry.qty));
      if (!entry.itemId || !Number.isFinite(qty) || qty <= 0 || qty > 100) continue;
      const pItem = priceMap.get(entry.itemId);
      if (!pItem) continue;
      const catObj = pItem.categoryId as unknown as { name?: string; service?: string } | null;
      const unitPrice =
        pItem.pricingMode === 'per_kg'
          ? ((pItem as unknown as { ratePerKg?: number }).ratePerKg ?? 0)
          : (pItem.variants?.[0]?.pricePaise ?? 0);
      const lineTotal = Math.round(unitPrice * qty);
      lines.push({
        lineType: 'item',
        priceListItemId: pItem._id,
        description: `${pItem.name}${catObj?.name ? ` (${catObj.name})` : ''}`,
        service: catObj?.service || 'dry_cleaning',
        categoryName: catObj?.name || null,
        qty,
        unitPrice,
        sacCode: pItem.sacCode || '999712',
        gstRate: pItem.gstRate ?? 0,
        lineTotal,
      });
    }

    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

    const order = await Order.create({
      storeId: hqStore._id,
      customerId: customer._id,
      orderRef,
      fyLabel,
      seq,
      status: 'BOOKED',
      statusHistory: [
        {
          status: 'BOOKED',
          at: new Date(),
          by: adminUser._id,
          note: 'Booked via Customer Portal',
        },
      ],
      lines,
      subtotal,
      taxableValue: subtotal,
      total: subtotal,
      expectedReadyAt,
      pickupZone: pocket,
      pickupLocation: loc ?? undefined,
      notes: `[${pocket} • ${pickupDate} • ${pickupSlot}] Address: ${address}${notes ? ` | Note: ${notes}` : ''}`,
      createdBy: adminUser._id,
    });

    const token = billToken(order._id.toString());
    const origin = req.headers.origin || undefined;
    const wp = buildWhatsappOrderMessage({
      orderId: order._id.toString(),
      orderRef: order.orderRef,
      customerName: customer.name,
      customerPhone: customer.phone,
      lines: lines.map((l) => ({ description: l.description, qty: l.qty, lineTotal: l.lineTotal })),
      totalPaise: order.total,
      amountPaidPaise: 0,
      paymentStatus: order.paymentStatus,
      expectedReadyAt: order.expectedReadyAt,
      billToken: token,
      baseUrl: typeof origin === 'string' ? origin : undefined,
      upiId: hqStore.upiId || undefined,
      helpline: hqStore.helplinePhone || undefined,
    });

    res.status(201).json({
      success: true,
      data: {
        order: {
          ...order.toObject(),
          billToken: token,
          whatsappMessage: wp.message,
          whatsappUrl: wp.whatsappUrl,
        },
      },
    });
  }),
);

router.post(
  '/orders/:orderId/upi-utr',
  asyncHandler(async (req: Request, res: Response) => {
    const session = getCustomerSession(req);
    if (!session) throw ApiError.unauthorized('Customer login required');
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      throw ApiError.badRequest('Invalid orderId.');
    }
    const utr = String(req.body?.utr ?? '').trim().slice(0, 40);
    if (utr.length < 6) {
      throw ApiError.badRequest('Please enter a valid UPI UTR / Reference number (min 6 characters).');
    }

    const order = await Order.findOne({ _id: req.params.orderId, customerId: session.customerId });
    if (!order) throw ApiError.notFound('Order not found');

    order.upiTransactionRef = utr;
    order.upiSubmittedAt = new Date();
    order.notes = order.notes ? `${order.notes} | UPI UTR: ${utr}` : `UPI UTR: ${utr}`;
    await order.save();

    res.json({ success: true, data: { order } });
  }),
);

export default router;
