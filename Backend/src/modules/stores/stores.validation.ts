import { body, param } from 'express-validator';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CODE_REGEX = /^[A-Z0-9]{2,10}$/;
const PINCODE_REGEX = /^\d{6}$/;
const PHONE_REGEX = /^\d{7,15}$/;
const DIAL_CODE_REGEX = /^\+\d{1,4}$/;

/** Keep only digits — the form may send spaces/dashes; the national number is stored bare. */
const digitsOnly = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : v);

export const createStoreValidation = [
  body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Store name is required'),

  body('code')
    .isString()
    .customSanitizer((value: string) => value.trim().toUpperCase())
    .matches(CODE_REGEX)
    .withMessage('Code must be 2-10 uppercase letters/numbers, e.g. NL02'),

  // Optional — an unregistered franchise can be onboarded now and add its
  // GSTIN later via edit. When present it must be a real 15-char GSTIN.
  body('gstin')
    .optional({ values: 'falsy' })
    .isString()
    .customSanitizer((value: string) => value.trim().toUpperCase())
    .matches(GSTIN_REGEX)
    .withMessage('Enter a valid 15-character GSTIN'),

  body('phone').customSanitizer(digitsOnly).matches(PHONE_REGEX).withMessage('Enter a valid store phone (digits only)'),
  body('dialCode').optional({ values: 'falsy' }).matches(DIAL_CODE_REGEX).withMessage('Invalid country code'),

  body('maxDiscountPct').optional().isFloat({ min: 0, max: 100 }).withMessage('Discount cap must be 0-100'),
  body('gstEnabled').optional().isBoolean().withMessage('gstEnabled must be true/false'),

  body('address.line1').isString().trim().notEmpty().withMessage('Address line 1 is required'),
  body('address.line2').optional({ values: 'falsy' }).isString().trim(),
  body('address.city').isString().trim().notEmpty().withMessage('City is required'),
  body('address.state').isString().trim().notEmpty().withMessage('State is required'),
  body('address.pincode').isString().trim().matches(PINCODE_REGEX).withMessage('Pincode must be 6 digits'),

  body('owner.name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Owner name is required'),
  body('owner.email').isEmail().withMessage('Valid owner email required').normalizeEmail(),
  body('owner.phone').customSanitizer(digitsOnly).matches(PHONE_REGEX).withMessage('Enter a valid owner phone (digits only)'),
  body('owner.dialCode').optional({ values: 'falsy' }).matches(DIAL_CODE_REGEX).withMessage('Invalid country code'),
  body('owner.password')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Owner password must be at least 8 characters'),
];

// Store code is immutable after creation — it's baked into order refs,
// customer codes, and barcodes. Editing profile fields only.
export const updateStoreValidation = [
  param('id').isMongoId(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }),
  body('phone').optional().customSanitizer(digitsOnly).matches(PHONE_REGEX).withMessage('Enter a valid store phone (digits only)'),
  body('dialCode').optional({ values: 'falsy' }).matches(DIAL_CODE_REGEX).withMessage('Invalid country code'),
  // "" clears the GSTIN (service stores null); absent = unchanged.
  body('gstin')
    .optional({ values: 'falsy' })
    .isString()
    .customSanitizer((value: string) => value.trim().toUpperCase())
    .matches(GSTIN_REGEX)
    .withMessage('Enter a valid 15-character GSTIN'),
  body('maxDiscountPct').optional().isFloat({ min: 0, max: 100 }).withMessage('Discount cap must be 0-100'),
  body('gstEnabled').optional().isBoolean().withMessage('gstEnabled must be true/false'),
  body('address.line1').optional().isString().trim().notEmpty(),
  body('address.line2').optional({ values: 'falsy' }).isString().trim(),
  body('address.city').optional().isString().trim().notEmpty(),
  body('address.state').optional().isString().trim().notEmpty(),
  body('address.pincode').optional().isString().trim().matches(PINCODE_REGEX).withMessage('Pincode must be 6 digits'),
];

export const storeIdValidation = [param('id').isMongoId()];
