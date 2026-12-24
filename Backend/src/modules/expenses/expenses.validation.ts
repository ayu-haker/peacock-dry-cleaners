import { body, param, query } from 'express-validator';

export const listExpensesValidation = [
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

// itemName is a preset OR a short custom label — capped so a client can't store
// an unbounded blob. value arrives in rupees and is converted to paise server-side.
export const createExpenseValidation = [
  body('itemName').isString().trim().isLength({ min: 2, max: 60 }).withMessage('Choose or enter an expense item'),
  body('value').isFloat({ min: 0, max: 100000000 }).withMessage('Enter a valid amount'),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const updateExpenseValidation = [
  param('id').isMongoId(),
  body('itemName').optional().isString().trim().isLength({ min: 2, max: 60 }),
  body('value').optional().isFloat({ min: 0, max: 100000000 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];
