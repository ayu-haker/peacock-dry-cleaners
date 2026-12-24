import { query } from 'express-validator';
import { PAYMENT_METHODS } from '../payments/payments.model';

export const customerReportValidation = [
  query('storeId').optional().isMongoId().withMessage('Invalid storeId'),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

// Shared filters for the date-ranged reports. Page size is capped at 30 for the
// API (list) endpoints; the export route omits page/limit and streams all rows.
const commonFilters = [
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('orderNumber').optional().isString().trim().isLength({ max: 60 }),
  query('customerName').optional().isString().trim().isLength({ max: 120 }),
  query('dateFrom').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid from date'),
  query('dateTo').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid to date'),
];

const listPaging = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 30 }).toInt(),
];

export const orderReportValidation = [...commonFilters, ...listPaging];
export const orderReportExportValidation = [...commonFilters];

export const salesReportValidation = [
  ...commonFilters,
  query('method').optional({ values: 'falsy' }).isIn(PAYMENT_METHODS).withMessage('Invalid payment mode'),
  ...listPaging,
];
export const salesReportExportValidation = [
  ...commonFilters,
  query('method').optional({ values: 'falsy' }).isIn(PAYMENT_METHODS).withMessage('Invalid payment mode'),
];

export const deliveryReportValidation = [...commonFilters, ...listPaging];
export const deliveryReportExportValidation = [...commonFilters];

export const pendingReportValidation = [
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('dateFrom').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid from date'),
  query('dateTo').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid to date'),
  ...listPaging,
];
export const pendingReportExportValidation = [
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('dateFrom').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid from date'),
  query('dateTo').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid to date'),
];
