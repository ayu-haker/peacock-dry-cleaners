import { Router, type Request, type Response } from 'express';
import { requireRole } from '../../middlewares/authGuard';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/ApiError';
import { Store } from './stores.model';
import {
  createStoreHandler,
  deactivateStoreHandler,
  deleteStoreHandler,
  listStoresHandler,
  reactivateStoreHandler,
  updateStoreHandler,
} from './stores.controller';
import { createStoreValidation, storeIdValidation, updateStoreValidation } from './stores.validation';

const router = Router();

// Stores are HQ-only (AGENTS.md §3: users/stores created by HQ admin only; GUARDRAIL #8-adjacent).
router.use(requireRole('super_admin'));

router.get(
  '/upi-config',
  asyncHandler(async (_req: Request, res: Response) => {
    const hq = (await Store.findOne({ isHeadquarters: true }).lean()) ?? (await Store.findOne().lean());
    if (!hq) throw ApiError.notFound('HQ store not found');
    res.json({
      success: true,
      data: {
        upiId: hq.upiId || 'namastelondonts4@okaxis',
        upiPayeeName: hq.upiPayeeName || 'Peacock Dry Cleaners',
        helplinePhone: hq.helplinePhone || '7234081371',
      },
    });
  }),
);

router.patch(
  '/upi-config',
  asyncHandler(async (req: Request, res: Response) => {
    const upiId = String(req.body?.upiId ?? '').trim();
    const upiPayeeName = String(req.body?.upiPayeeName ?? 'Peacock Dry Cleaners').trim().slice(0, 80);
    const helplinePhone = String(req.body?.helplinePhone ?? '7234081371').replace(/\D/g, '').slice(-10);

    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(upiId)) {
      throw ApiError.badRequest('Please enter a valid UPI ID (e.g. business@okaxis).');
    }
    if (helplinePhone.length !== 10) {
      throw ApiError.badRequest('Please enter a valid 10-digit helpline/GPay number.');
    }

    const hq = (await Store.findOne({ isHeadquarters: true })) ?? (await Store.findOne());
    if (!hq) throw ApiError.notFound('HQ store not found');

    hq.upiId = upiId;
    hq.upiPayeeName = upiPayeeName || 'Peacock Dry Cleaners';
    hq.helplinePhone = helplinePhone;
    await hq.save();

    res.json({
      success: true,
      data: {
        upiId: hq.upiId,
        upiPayeeName: hq.upiPayeeName,
        helplinePhone: hq.helplinePhone,
      },
    });
  }),
);

router.get('/', listStoresHandler);
router.post('/', createStoreValidation, validate, createStoreHandler);
router.patch('/:id', updateStoreValidation, validate, updateStoreHandler);
router.post('/:id/deactivate', storeIdValidation, validate, deactivateStoreHandler);
router.post('/:id/reactivate', storeIdValidation, validate, reactivateStoreHandler);
router.delete('/:id', storeIdValidation, validate, deleteStoreHandler);

export default router;
