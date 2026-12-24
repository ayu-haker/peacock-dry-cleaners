import { body, param } from 'express-validator';

export const walletIdValidation = [param('id').isMongoId()];

export const topUpValidation = [
  param('id').isMongoId(),
  body('amount').isFloat({ min: 1 }).withMessage('Top-up amount must be at least ₹1'),
  body('method').isIn(['cash', 'upi']).withMessage('Invalid payment method'),
  body('note').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
];
