import { Router } from 'express';
import { requireRole } from '../../middlewares/authGuard';
import { validate } from '../../middlewares/validate';
import { createAddonHandler, deleteAddonHandler, listAddonsHandler } from './addon.controller';
import { createAddonValidation, deleteAddonValidation } from './addon.validation';

const router = Router();

// Anyone authenticated can read the pick list (they need it to build an order).
router.get('/', listAddonsHandler);
// Catalog writes: HQ manages global add-ons, a store manager manages their own.
router.post('/', requireRole('super_admin', 'store_manager'), createAddonValidation, validate, createAddonHandler);
router.delete('/:id', requireRole('super_admin', 'store_manager'), deleteAddonValidation, validate, deleteAddonHandler);

export default router;
