import { Router } from 'express';
import { storeScope } from '../../middlewares/storeScope';
import { overviewHandler, deliveryPlanHandler } from './dashboard.controller';

const router = Router();

// storeScope: store staff get their own store's numbers; super_admin gets
// every store plus the consolidated roll-up.
router.use(storeScope);

router.get('/overview', overviewHandler);
router.get('/delivery-plan', deliveryPlanHandler);

export default router;
