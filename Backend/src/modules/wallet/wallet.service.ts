import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { formatPaiseAsInr, rupeesToPaise } from '../../utils/money';
import { AuditLog } from '../audit/audit.model';
import { Customer, type CustomerDoc } from '../customers/customers.model';
import { createAppNotification } from '../notifications/appNotification.service';
import { queueWhatsApp } from '../notifications/notifications.service';
import { WalletTxn, type WalletTxnDoc } from './walletTxn.model';

/** A low balance at or below this (paise) triggers the WhatsApp top-up reminder. */
export const LOW_BALANCE_THRESHOLD = 20000; // ₹200

async function findCustomer(customerId: string, storeFilter: Record<string, unknown>): Promise<CustomerDoc> {
  const customer = await Customer.findOne({ _id: customerId, ...storeFilter });
  if (!customer) throw ApiError.notFound('Customer not found');
  return customer;
}

export interface TopUpInput {
  /** Rupees — converted to paise. */
  amount: number;
  method: 'cash' | 'upi';
  note?: string;
}

export async function topUpWallet(
  customerId: string,
  storeFilter: Record<string, unknown>,
  input: TopUpInput,
  userId: string,
): Promise<{ balance: number; txn: WalletTxnDoc }> {
  const customer = await findCustomer(customerId, storeFilter);
  const amount = rupeesToPaise(input.amount);
  if (amount <= 0) throw ApiError.badRequest('Top-up amount must be greater than 0');

  const updated = await Customer.findOneAndUpdate(
    { _id: customer._id },
    { $inc: { walletBalance: amount } },
    { new: true },
  );
  const balance = updated!.walletBalance ?? amount;

  const txn = await WalletTxn.create({
    storeId: customer.storeId,
    customerId: customer._id,
    type: 'topup',
    amount,
    balanceAfter: balance,
    method: input.method,
    note: input.note ?? null,
    createdBy: userId,
  });

  await AuditLog.create({
    storeId: customer.storeId,
    userId,
    action: 'payment_collected',
    entityType: 'WalletTxn',
    entityId: txn._id,
    before: null,
    after: { customerCode: customer.customerCode, topup: amount, balanceAfter: balance, method: input.method },
  });

  await createAppNotification({
    storeId: customer.storeId,
    type: 'wallet_topup',
    title: `Wallet top-up · ${customer.name}`,
    message: `${formatPaiseAsInr(amount)} added · balance ${formatPaiseAsInr(balance)}`,
  });

  return { balance, txn };
}

/**
 * Deducts an order payment from the customer's wallet. Atomic + guarded so the
 * balance can never go negative (a concurrent debit loses and gets a clear
 * error). Writes the ledger entry and fires the low-balance WhatsApp reminder
 * when the balance crosses the threshold. Returns the new balance.
 *
 * Called by orders.recordPayment when method === 'wallet' — it still records
 * the Payment and bumps the order's amountPaid.
 */
export async function debitWalletForOrder(
  customer: CustomerDoc,
  amount: number,
  orderId: Types.ObjectId,
  userId: string,
): Promise<number> {
  const before = customer.walletBalance ?? 0;
  if (before < amount) {
    throw ApiError.badRequest(
      `Wallet balance ${formatPaiseAsInr(before)} is less than ${formatPaiseAsInr(amount)}. Top up or use cash/UPI.`,
    );
  }

  const updated = await Customer.findOneAndUpdate(
    { _id: customer._id, walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { new: true },
  );
  if (!updated) {
    throw ApiError.conflict('Wallet was just updated — refresh and try again.');
  }
  const balance = updated.walletBalance ?? 0;

  await WalletTxn.create({
    storeId: customer.storeId,
    customerId: customer._id,
    type: 'debit',
    amount,
    balanceAfter: balance,
    orderId,
    createdBy: userId,
  });

  // Low-balance reminder fires once, as the balance crosses the threshold.
  if (before > LOW_BALANCE_THRESHOLD && balance <= LOW_BALANCE_THRESHOLD) {
    await createAppNotification({
      storeId: customer.storeId,
      type: 'wallet_low',
      title: `Low wallet · ${customer.name}`,
      message: `Balance ${formatPaiseAsInr(balance)} — remind the customer to top up`,
      orderId,
    });
    await queueWhatsApp({
      storeId: customer.storeId,
      customerId: customer._id,
      orderId,
      phone: customer.phone,
      type: 'wallet_low',
      templateName: 'wallet_low_balance',
      idempotencyKey: `wallet_low:${customer._id.toString()}:${orderId.toString()}`,
    });
  }

  return balance;
}

/**
 * Credits paise back to a customer's wallet and writes the matching 'refund'
 * ledger row — the reversal used when an order payment debited the wallet but a
 * later step failed, so balance and WalletTxn history stay reconcilable (never a
 * bare balance poke).
 */
export async function refundWalletForOrder(
  customerId: Types.ObjectId,
  amount: number,
  orderId: Types.ObjectId,
  userId: string,
): Promise<void> {
  const updated = await Customer.findOneAndUpdate(
    { _id: customerId },
    { $inc: { walletBalance: amount } },
    { new: true },
  );
  if (!updated) throw ApiError.notFound('Customer not found');
  await WalletTxn.create({
    storeId: updated.storeId,
    customerId,
    type: 'refund',
    amount,
    balanceAfter: updated.walletBalance ?? amount,
    orderId,
    createdBy: userId,
    note: 'Auto-reversal: order payment could not be recorded',
  });
}

export async function getWallet(
  customerId: string,
  storeFilter: Record<string, unknown>,
  limit = 20,
): Promise<{ balance: number; transactions: WalletTxnDoc[] }> {
  const customer = await findCustomer(customerId, storeFilter);
  const transactions = await WalletTxn.find({ customerId: customer._id })
    .sort({ createdAt: -1 })
    .limit(Math.min(limit, 100));
  return { balance: customer.walletBalance ?? 0, transactions };
}
