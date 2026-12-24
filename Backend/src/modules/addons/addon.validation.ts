import { body, param } from 'express-validator';

export const createAddonValidation = [
  body('name').isString().trim().isLength({ min: 1, max: 60 }).withMessage('Add-on name is required'),
  // Money as integer paise (GUARDRAIL #3). Cap at ₹1,00,000 to catch fat-finger entries.
  body('pricePaise').isInt({ min: 0, max: 10000000 }).withMessage('Invalid add-on price').toInt(),
];

export const deleteAddonValidation = [param('id').isMongoId().withMessage('Invalid add-on')];
