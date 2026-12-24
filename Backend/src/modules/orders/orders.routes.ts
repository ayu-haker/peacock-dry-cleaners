import { Router } from 'express';
import { requireCapability } from '../../middlewares/authGuard';
import { idempotency } from '../../middlewares/idempotency';
import { scanLimiter } from '../../middlewares/rateLimiter';
import { storeScope } from '../../middlewares/storeScope';
import { validate } from '../../middlewares/validate';
import {
  advanceStatusHandler,
  bucketCountsHandler,
  bulkAdvanceStatusHandler,
  correctStatusHandler,
  createOrderHandler,
  editOrderHandler,
  getOrderHandler,
  listOrdersHandler,
  markGarmentConditionHandler,
  printLabelsHandler,
  recordPaymentHandler,
  scanGarmentHandler,
} from './orders.controller';
import {
  advanceStatusValidation,
  bulkStatusValidation,
  correctStatusValidation,
  createOrderValidation,
  editOrderValidation,
  getOrderValidation,
  listOrdersValidation,
  markConditionValidation,
  printLabelsValidation,
  recordPaymentValidation,
  scanValidation,
} from './orders.validation';

const router = Router();

router.use(storeScope);
// Everything on this router is order work; collecting money also needs view_money.
router.use(requireCapability('manage_orders'));

router.get('/', listOrdersValidation, validate, listOrdersHandler);
router.post('/', idempotency, createOrderValidation, validate, createOrderHandler);
// Must precede "/:id/status" or Express treats "bulk" as an order id.
router.post('/bulk/status', bulkStatusValidation, validate, bulkAdvanceStatusHandler);
// Barcode scanning (Receive at HQ / Dispatch). HQ-operator check is in the handler.
router.post('/scan', scanLimiter, scanValidation, validate, scanGarmentHandler);
// Must precede "/:id" or Express treats "counts" as an order id.
router.get('/counts', bucketCountsHandler);
router.get('/:id', getOrderValidation, validate, getOrderHandler);
router.patch('/:id/edit', editOrderValidation, validate, editOrderHandler);
router.post('/:id/status', advanceStatusValidation, validate, advanceStatusHandler);
router.post('/:id/correct-status', correctStatusValidation, validate, correctStatusHandler);
router.post('/:id/garments/condition', markConditionValidation, validate, markGarmentConditionHandler);
router.post('/:id/payments', requireCapability('view_money'), idempotency, recordPaymentValidation, validate, recordPaymentHandler);
router.post('/:id/print-labels', printLabelsValidation, validate, printLabelsHandler);

export default router;
