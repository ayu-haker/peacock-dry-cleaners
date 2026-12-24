import { Router } from 'express';
import { requireRole } from '../../middlewares/authGuard';
import { validate } from '../../middlewares/validate';
import {
  createItemHandler,
  deleteItemHandler,
  listCategoriesHandler,
  listItemsHandler,
  updateItemHandler,
} from './pricelist.controller';
import {
  createItemValidation,
  deleteItemValidation,
  listCategoriesValidation,
  listItemsValidation,
  updateItemValidation,
} from './pricelist.validation';

const router = Router();

// Every authenticated role browses the master price list (AGENTS.md §1: HQ
// controls it, every store displays it read-only).
router.get('/categories', listCategoriesValidation, validate, listCategoriesHandler);
router.get('/items', listItemsValidation, validate, listItemsHandler);

// Only HQ may write to it (GUARDRAIL #8).
router.post('/items', requireRole('super_admin'), createItemValidation, validate, createItemHandler);
router.patch('/items/:id', requireRole('super_admin'), updateItemValidation, validate, updateItemHandler);
router.delete('/items/:id', requireRole('super_admin'), deleteItemValidation, validate, deleteItemHandler);

export default router;
