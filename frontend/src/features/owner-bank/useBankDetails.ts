import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';

/** Payout bank details as the owner sees them (the account number is always masked). */
export interface OwnerBankDetails {
  configured: boolean;
  bank_name?: string;
  bank_branch?: string;
  account_holder_name?: string;
  account_number_masked?: string;
  bank_details_updated_at?: string | null;
}

export function useBankDetails() {
  return useApi(() => api.get<OwnerBankDetails>('/api/v1/owner/bank-details'));
}

/** Strip spaces and dashes the same way the server does before checking the digits. */
export const cleanAccountNumber = (value: string) => value.replace(/[\s-]/g, '');
