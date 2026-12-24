import { body, query } from 'express-validator';

export const listNotificationsValidation = [query('limit').optional().isInt({ min: 1, max: 50 }).toInt()];

export const markReadValidation = [
  body('ids').optional().isArray(),
  body('ids.*').optional().isMongoId(),
];
