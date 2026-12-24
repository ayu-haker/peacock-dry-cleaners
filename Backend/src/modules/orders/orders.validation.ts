import { body, param, query } from 'express-validator';
import { ORDER_STATUSES } from './orders.model';

export const scanValidation = [
  body('op').isIn(['receive', 'dispatch', 'auto']).withMessage('Invalid scan operation'),
  body('barcode').isString().trim().isLength({ min: 1, max: 120 }).withMessage('Scan a barcode'),
];

// Shared order-body rules — createOrder adds customerId, editOrder takes it from the order.
const orderBodyValidation = [
  body('lines').isArray({ min: 1 }).withMessage('Order must have at least one item'),
  body('lines.*.priceListItemId').isMongoId().withMessage('Invalid item'),
  // per-piece
  body('lines.*.variantId').optional().isMongoId().withMessage('Invalid size/variant'),
  body('lines.*.qty').optional().isInt({ min: 1, max: 999 }).withMessage('Qty must be at least 1'),
  // per-kg (the service enforces which fields a given item actually needs)
  body('lines.*.weightKg').optional().isFloat({ min: 0.01, max: 999 }).withMessage('Invalid weight'),
  body('lines.*.garments').optional().isArray().withMessage('garments must be an array'),
  body('lines.*.garments.*.typeName').optional().isString().trim().isLength({ min: 1, max: 60 }).withMessage('Garment name required'),
  body('lines.*.garments.*.qty').optional().isInt({ min: 1, max: 999 }).withMessage('Garment qty must be at least 1'),
  // Add-ons: extra chargeable lines (name + integer paise). Blank/zero rows are dropped server-side.
  body('addons').optional().isArray().withMessage('addons must be an array'),
  body('addons.*.name').optional().isString().trim().isLength({ min: 1, max: 60 }).withMessage('Add-on name required'),
  body('addons.*.pricePaise').optional().isInt({ min: 0, max: 10000000 }).withMessage('Invalid add-on price'),
  body('addons.*.forItem').optional({ values: 'falsy' }).isString().trim().isLength({ max: 80 }),
  body('discountPct').optional().isFloat({ min: 0, max: 100 }).withMessage('Invalid discount %'),
  body('discountAmount').optional().isFloat({ min: 0 }).withMessage('Invalid discount amount'),
  body('discountReason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('advanceAmount').optional().isFloat({ min: 0 }).withMessage('Invalid advance amount'),
  body('advanceMethod').optional().isIn(['cash', 'upi']).withMessage('Invalid payment method'),
  body('expectedReadyAt').optional().isISO8601().withMessage('Invalid date'),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
];

export const createOrderValidation = [
  body('customerId').isMongoId().withMessage('customerId is required'),
  ...orderBodyValidation,
];

/** Full edit of a BOOKED order — same body as create, customer comes from the order. */
export const editOrderValidation = [param('id').isMongoId(), ...orderBodyValidation];

export const getOrderValidation = [param('id').isMongoId()];

export const listOrdersValidation = [
  query('storeId').optional().isMongoId().withMessage('Invalid storeId'),
  query('customerId').optional().isMongoId(),
  query('customerName').optional().isString().trim().isLength({ max: 120 }),
  query('q').optional().isString().trim().isLength({ max: 120 }),
  query('customerCode').optional().isString().trim().isLength({ max: 40 }),
  query('orderNumber').optional().isString().trim().isLength({ max: 60 }),
  query('challan').optional().isString().trim().isLength({ max: 40 }),
  query('amount').optional().isFloat({ min: 0 }).toFloat(),
  query('status').optional().isIn(ORDER_STATUSES).withMessage('Invalid status'),
  query('bucket')
    .optional()
    .isIn(['new', 'processing', 'ready', 'delivered', 'onHold'])
    .withMessage('Invalid bucket'),
  query('activeOnly').optional().isBoolean().toBoolean(),
  query('dateFrom').optional().isISO8601(),
  query('dateTo').optional().isISO8601(),
  query('dueOn').optional().isISO8601(),
  query('overdue').optional().isBoolean().toBoolean(),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const printLabelsValidation = [
  param('id').isMongoId(),
  body('lineIds').optional().isArray(),
  body('lineIds.*').optional().isMongoId(),
];

export const advanceStatusValidation = [
  param('id').isMongoId(),
  body('toStatus').isIn(ORDER_STATUSES).withMessage('Invalid target status'),
  body('count').optional().isInt({ min: 0, max: 9999 }).withMessage('Invalid count'),
  body('note').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const bulkStatusValidation = [
  body('orderIds').isArray({ min: 1, max: 200 }).withMessage('Select at least one order'),
  body('orderIds.*').isMongoId().withMessage('Invalid order'),
  body('toStatus').isIn(ORDER_STATUSES).withMessage('Invalid target status'),
];

export const correctStatusValidation = [
  param('id').isMongoId(),
  body('toStatus').isIn(ORDER_STATUSES).withMessage('Invalid status'),
  body('reason').isString().trim().isLength({ min: 1, max: 300 }).withMessage('A reason is required'),
];


export const markConditionValidation = [
  param('id').isMongoId(),
  body('lineIds').isArray({ min: 1 }).withMessage('Select at least one garment'),
  body('lineIds.*').isMongoId().withMessage('Invalid garment line'),
  body('condition').isIn(['ok', 'missing', 'damaged']).withMessage('Invalid condition'),
  body('note').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const recordPaymentValidation = [
  param('id').isMongoId(),
  body('amount').isFloat({ min: 0.01 }).withMessage('Amount must be greater than 0'),
  body('method').isIn(['cash', 'upi', 'wallet']).withMessage('Invalid payment method'),
  body('roundOff').optional().isBoolean().toBoolean(),
];
