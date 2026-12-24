import { body, param, query } from 'express-validator';
import { PRICELIST_SERVICES } from './pricelistCategory.model';
import { PRICING_MODES } from './pricelistItem.model';

export const listCategoriesValidation = [
  query('service').optional().isIn(PRICELIST_SERVICES).withMessage('Invalid service'),
];

export const listItemsValidation = [
  query('categoryId').isMongoId().withMessage('categoryId is required'),
];

/**
 * A per-piece item carries one or more variants (each a label + rupee price);
 * a per-kg item carries ratePerKg (rupees) and an optional minKg. The service
 * layer converts rupees → paise. express-validator can't easily express
 * "required only when pricingMode is X", so the hard invariant is enforced in
 * the service + the model's pre-validate hook; here we validate shapes.
 */
const sharedItemFields = [
  // Optional here so updates can be partial; create requires it explicitly below.
  body('name').optional().isString().trim().isLength({ min: 1, max: 120 }).withMessage('Item name is required'),
  body('sacCode').optional().isString().trim().isLength({ min: 4, max: 10 }).withMessage('Invalid SAC code'),
  body('gstRate').optional().isFloat({ min: 0, max: 100 }).withMessage('GST rate must be 0-100'),

  body('variants').optional().isArray().withMessage('variants must be an array'),
  body('variants.*.label').optional().isString().trim().isLength({ min: 1, max: 40 }).withMessage('Variant label is required'),
  body('variants.*.price').optional().isFloat({ min: 0.01 }).withMessage('Variant price must be greater than 0'),
  body('pieceCount').optional().isInt({ min: 1, max: 50 }).withMessage('Pieces per item must be 1-50').toInt(),
  body('pieceLabels').optional().isArray({ max: 50 }).withMessage('pieceLabels must be an array'),
  body('pieceLabels.*').optional({ values: 'falsy' }).isString().trim().isLength({ max: 40 }),

  body('ratePerKg').optional().isFloat({ min: 0.01 }).withMessage('Per-kg rate must be greater than 0'),
  body('minKg').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('minKg must be 0 or more'),
];

export const createItemValidation = [
  body('categoryId').isMongoId().withMessage('categoryId is required'),
  body('name').isString().trim().isLength({ min: 1, max: 120 }).withMessage('Item name is required'),
  body('pricingMode').isIn(PRICING_MODES).withMessage('pricingMode must be per_piece or per_kg'),
  ...sharedItemFields,
];

export const updateItemValidation = [
  param('id').isMongoId(),
  body('pricingMode').optional().isIn(PRICING_MODES).withMessage('pricingMode must be per_piece or per_kg'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
  ...sharedItemFields,
];

export const deleteItemValidation = [param('id').isMongoId()];
