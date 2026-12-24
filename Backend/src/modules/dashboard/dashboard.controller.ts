import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { narrowStoreFilter } from '../../utils/storeFilter';
import * as dashboardService from './dashboard.service';
import type { DashboardOverview } from './dashboard.service';

/** Zero out revenue for users without view_money — pipeline counts/turnaround stay. */
function stripMoney(o: DashboardOverview): DashboardOverview {
  const zero = { billed: 0, collected: 0, outstanding: 0 };
  return {
    stores: o.stores.map((s) => ({ ...s, revenue: zero, today: { ...s.today, revenue: 0 }, month: { ...s.month, revenue: 0 } })),
    consolidated: {
      ...o.consolidated,
      revenue: zero,
      today: { ...o.consolidated.today, revenue: 0 },
      month: { ...o.consolidated.month, revenue: 0 },
    },
  };
}

export const overviewHandler = asyncHandler(async (req: Request, res: Response) => {
  const overview = await dashboardService.getOverview(req.storeFilter ?? {});
  const safe = req.user!.permissions.includes('view_money') ? overview : stripMoney(overview);
  res.json({ success: true, ...safe });
});

export const deliveryPlanHandler = asyncHandler(async (req: Request, res: Response) => {
  const { storeId, days } = req.query as { storeId?: string; days?: string };
  // HQ may scope to one store (?storeId); store users stay pinned to theirs.
  const filter = narrowStoreFilter(req, storeId);
  const plan = await dashboardService.getDeliveryPlan(filter, { days: days ? Number(days) : 4 });
  res.json({ success: true, ...plan });
});
