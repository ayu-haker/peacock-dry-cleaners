import { body, param } from 'express-validator';
import { CAPABILITIES, USER_ROLES } from './users.model';

const digitsOnly = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : v);

export const createUserValidation = [
  body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Name is required'),
  body('email').isEmail().withMessage('Valid email required').normalizeEmail(),
  body('phone').customSanitizer(digitsOnly).matches(/^\d{7,15}$/).withMessage('Enter a valid phone number'),
  body('dialCode').optional({ values: 'falsy' }).matches(/^\+\d{1,4}$/).withMessage('Invalid country code'),
  body('password').isString().isLength({ min: 8, max: 100 }).withMessage('Password must be at least 8 characters'),
  body('role').isIn(USER_ROLES).withMessage('Invalid role'),
  body('permissions').optional().isArray().withMessage('permissions must be an array'),
  body('permissions.*').optional().isIn(CAPABILITIES).withMessage('Invalid permission'),
  body('storeId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid store'),
];

export const updateUserValidation = [
  param('id').isMongoId(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }),
  body('phone').optional().customSanitizer(digitsOnly).matches(/^\d{7,15}$/).withMessage('Enter a valid phone number'),
  body('permissions').optional().isArray().withMessage('permissions must be an array'),
  body('permissions.*').optional().isIn(CAPABILITIES).withMessage('Invalid permission'),
  body('isActive').optional().isBoolean().withMessage('isActive must be true/false'),
];

export const loginValidation = [
  body('email').isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').isString().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
];

export const listStoreUsersValidation = [param('storeId').isMongoId()];

export const resetPasswordValidation = [
  param('id').isMongoId(),
  body('password')
    .isString()
    .isLength({ min: 8, max: 100 })
    .withMessage('Password must be at least 8 characters'),
];

// ~400 KB of base64 ≈ a 300 KB image — plenty for a small avatar the client
// already downscaled, while keeping the User doc from bloating.
const MAX_AVATAR_LENGTH = 400_000;

export const updateAvatarValidation = [
  body('avatarUrl')
    .custom((value: unknown) => value === null || typeof value === 'string')
    .withMessage('avatarUrl must be a string or null'),
  body('avatarUrl')
    .if(body('avatarUrl').notEmpty())
    .isString()
    .isLength({ max: MAX_AVATAR_LENGTH })
    .withMessage('Image is too large — please choose a smaller photo')
    .matches(/^data:image\/(png|jpeg|jpg|webp);base64,/)
    .withMessage('avatarUrl must be an image data URI'),
];

export const updateProfileValidation = [
  body('name').optional().isString().trim().isLength({ min: 2, max: 120 }).withMessage('Name must be 2-120 chars'),
  body('email').optional().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('phone').optional().isString().trim().isLength({ min: 8, max: 15 }).withMessage('Valid phone required'),
];

export const changePasswordValidation = [
  body('currentPassword').isString().isLength({ min: 1 }).withMessage('Current password is required'),
  body('newPassword').isString().isLength({ min: 8, max: 100 }).withMessage('New password must be at least 8 characters'),
];
