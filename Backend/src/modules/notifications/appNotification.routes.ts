import { Router } from 'express';
import { storeScope } from '../../middlewares/storeScope';
import { validate } from '../../middlewares/validate';
import { listNotificationsHandler, markReadHandler } from './appNotification.controller';
import { listNotificationsValidation, markReadValidation } from './appNotification.validation';

const router = Router();

// Store-scoped: store staff see their store's feed; super_admin sees all.
router.use(storeScope);

router.get('/', listNotificationsValidation, validate, listNotificationsHandler);
router.post('/mark-read', markReadValidation, validate, markReadHandler);

export default router;
