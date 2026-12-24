import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import type { PriceListService } from './pricelistCategory.model';
import * as pricelistService from './pricelist.service';
import type { CreateItemInput, UpdateItemInput } from './pricelist.service';

export const listCategoriesHandler = asyncHandler(async (req: Request, res: Response) => {
  const service = req.query.service as PriceListService | undefined;
  const categories = await pricelistService.listCategories(service);
  res.json({ success: true, categories });
});

export const listItemsHandler = asyncHandler(async (req: Request, res: Response) => {
  const categoryId = req.query.categoryId as string;
  const items = await pricelistService.listItems(categoryId);
  res.json({ success: true, items });
});

export const createItemHandler = asyncHandler(async (req: Request, res: Response) => {
  const item = await pricelistService.createItem(req.body as CreateItemInput, req.user!.id);
  res.status(201).json({ success: true, item });
});

export const updateItemHandler = asyncHandler(async (req: Request, res: Response) => {
  const item = await pricelistService.updateItem(
    req.params.id as string,
    req.body as UpdateItemInput,
    req.user!.id,
  );
  res.json({ success: true, item });
});

export const deleteItemHandler = asyncHandler(async (req: Request, res: Response) => {
  await pricelistService.deleteItem(req.params.id as string, req.user!.id);
  res.json({ success: true });
});
