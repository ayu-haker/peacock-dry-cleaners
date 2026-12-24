import { body, param, query } from 'express-validator';
import { CUSTOMER_SOURCES, CUSTOMER_STATUSES } from './customers.model';

export const listCustomersValidation = [
  query('search').optional().isString().trim().isLength({ max: 120 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

/** Keep only digits — the form may send spaces/dashes; the national number is stored bare. */
const digitsOnly = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : v);

export const createCustomerValidation = [
  body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Name is required'),
  body('phone').customSanitizer(digitsOnly).matches(/^\d{7,15}$/).withMessage('Enter a valid phone number'),
  body('dialCode').optional({ values: 'falsy' }).matches(/^\+\d{1,4}$/).withMessage('Invalid country code'),
  body('email').optional({ values: 'falsy' }).isEmail().withMessage('Invalid email').normalizeEmail(),
  body('address').optional({ values: 'falsy' }).isString().trim().isLength({ max: 250 }),
  body('city').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('state').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('pincode')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .matches(/^\d{6}$/)
    .withMessage('Pincode must be 6 digits'),
  body('gstNo').optional({ values: 'falsy' }).isString().trim().isLength({ max: 15 }),
  body('defaultDiscountPct').optional().isFloat({ min: 0, max: 100 }).withMessage('Discount % must be 0-100'),
  body('source').isIn(CUSTOMER_SOURCES).withMessage('Invalid source'),
  body('referredBy').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
];

export const updateCustomerValidation = [
  param('id').isMongoId(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }),
  body('phone').optional().customSanitizer(digitsOnly).matches(/^\d{7,15}$/).withMessage('Enter a valid phone number'),
  body('dialCode').optional({ values: 'falsy' }).matches(/^\+\d{1,4}$/).withMessage('Invalid country code'),
  body('email').optional({ values: 'falsy' }).isEmail().normalizeEmail(),
  body('address').optional({ values: 'falsy' }).isString().trim().isLength({ max: 250 }),
  body('city').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('state').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('pincode')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .matches(/^\d{6}$/),
  body('gstNo').optional({ values: 'falsy' }).isString().trim().isLength({ max: 15 }),
  body('defaultDiscountPct').optional().isFloat({ min: 0, max: 100 }).withMessage('Discount % must be 0-100'),
  body('source').optional().isIn(CUSTOMER_SOURCES),
  body('referredBy').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('status').optional().isIn(CUSTOMER_STATUSES),
];

export const getCustomerValidation = [param('id').isMongoId()];
