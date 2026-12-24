import { Router } from 'express';
import { requireCapability, requireRole } from '../../middlewares/authGuard';
import { authLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import {
  changePasswordHandler,
  createUserHandler,
  listStoreUsersHandler,
  listUsersHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  profileHandler,
  resetPasswordHandler,
  updateAvatarHandler,
  updateProfileHandler,
  updateUserHandler,
} from './users.controller';
import {
  changePasswordValidation,
  createUserValidation,
  listStoreUsersValidation,
  loginValidation,
  resetPasswordValidation,
  updateAvatarValidation,
  updateProfileValidation,
  updateUserValidation,
} from './users.validation';

const router = Router();

router.post('/login', authLimiter, loginValidation, validate, loginHandler);
router.post('/logout', logoutHandler);
router.get('/me', meHandler);

// Full DB-backed profile (name/email/phone/store/avatar). The avatar is the
// only field a store user may change; the rest are HQ-controlled.
router.get('/profile', profileHandler);
router.patch('/profile/avatar', updateAvatarValidation, validate, updateAvatarHandler);

// HQ can edit their own name/email/phone and change their password. Store users
// stay HQ-managed (avatar only), so these are super_admin-gated.
router.patch('/profile', requireRole('super_admin'), updateProfileValidation, validate, updateProfileHandler);
router.post(
  '/change-password',
  requireRole('super_admin'),
  authLimiter,
  changePasswordValidation,
  validate,
  changePasswordHandler,
);

// Users tab — HQ and anyone with manage_users (store managers for their store).
router.get('/users', requireCapability('manage_users'), listUsersHandler);
router.post('/users', requireCapability('manage_users'), authLimiter, createUserValidation, validate, createUserHandler);
router.patch('/users/:id', requireCapability('manage_users'), updateUserValidation, validate, updateUserHandler);

// Listing a specific store's users is the HQ Stores-tab break-glass view.
router.get(
  '/stores/:storeId/users',
  requireRole('super_admin'),
  listStoreUsersValidation,
  validate,
  listStoreUsersHandler,
);
// Password reset: a store manages its own users' passwords, and HQ keeps a
// cross-store break-glass for a locked-out franchise. The service enforces the
// store scope (a manager is held to their own store). Rate-limited like login
// since it mints new credentials.
router.post(
  '/users/:id/reset-password',
  requireCapability('manage_users'),
  authLimiter,
  resetPasswordValidation,
  validate,
  resetPasswordHandler,
);

export default router;
