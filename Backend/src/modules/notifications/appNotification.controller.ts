import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './appNotification.service';

export const listNotificationsHandler = asyncHandler(async (req: Request, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const result = await service.listNotifications(req.storeFilter ?? {}, limit);
  res.json({ success: true, ...result });
});

export const markReadHandler = asyncHandler(async (req: Request, res: Response) => {
  const { ids } = req.body as { ids?: string[] };
  await service.markRead(req.storeFilter ?? {}, ids);
  res.json({ success: true });
});
