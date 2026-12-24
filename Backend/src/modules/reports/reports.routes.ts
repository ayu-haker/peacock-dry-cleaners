import { Router } from 'express';
import { requireCapability } from '../../middlewares/authGuard';
import { storeScope } from '../../middlewares/storeScope';
import { validate } from '../../middlewares/validate';
import {
  customerReportHandler,
  deliveryReportExportHandler,
  deliveryReportHandler,
  orderReportExportHandler,
  orderReportHandler,
  pendingReportExportHandler,
  pendingReportHandler,
  salesReportExportHandler,
  salesReportHandler,
} from './reports.controller';
import {
  customerReportValidation,
  deliveryReportExportValidation,
  deliveryReportValidation,
  orderReportExportValidation,
  orderReportValidation,
  pendingReportExportValidation,
  pendingReportValidation,
  salesReportExportValidation,
  salesReportValidation,
} from './reports.validation';

const router = Router();

// Reports are money; only users with view_money may see them. storeScope pins a
// store user to their own store (HQ spans all), so no one can read another
// store's report by crafting a query (GUARDRAIL #7).
router.use(storeScope);
router.use(requireCapability('view_money'));

router.get('/customers', customerReportValidation, validate, customerReportHandler);

router.get('/orders', orderReportValidation, validate, orderReportHandler);
router.get('/orders/export', orderReportExportValidation, validate, orderReportExportHandler);

router.get('/sales', salesReportValidation, validate, salesReportHandler);
router.get('/sales/export', salesReportExportValidation, validate, salesReportExportHandler);

router.get('/delivery', deliveryReportValidation, validate, deliveryReportHandler);
router.get('/delivery/export', deliveryReportExportValidation, validate, deliveryReportExportHandler);

router.get('/pending', pendingReportValidation, validate, pendingReportHandler);
router.get('/pending/export', pendingReportExportValidation, validate, pendingReportExportHandler);

export default router;
