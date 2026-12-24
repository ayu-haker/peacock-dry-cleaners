import { api } from './axios';

export type WalletTxnType = 'topup' | 'debit' | 'refund' | 'adjust';

export interface WalletTxn {
  _id: string;
  type: WalletTxnType;
  /** Paise. */
  amount: number;
  balanceAfter: number;
  orderId: string | null;
  method: 'cash' | 'upi' | null;
  note: string | null;
  createdAt: string;
}

export interface WalletState {
  /** Paise. */
  balance: number;
  transactions: WalletTxn[];
}

export async function getWallet(customerId: string): Promise<WalletState> {
  const { data } = await api.get<{ success: boolean } & WalletState>(`/customers/${customerId}/wallet`);
  return { balance: data.balance, transactions: data.transactions };
}

/** Add money to the wallet. Amount in rupees. */
export async function topUpWallet(
  customerId: string,
  amount: number,
  method: 'cash' | 'upi',
  note?: string,
): Promise<{ balance: number }> {
  const { data } = await api.post<{ success: boolean; balance: number }>(
    `/customers/${customerId}/wallet/topup`,
    { amount, method, note },
  );
  return { balance: data.balance };
}
