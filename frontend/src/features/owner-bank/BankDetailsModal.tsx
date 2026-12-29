import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { Alert, Button, Field, Input, Modal } from '../../components/ui';
import { cleanAccountNumber, type OwnerBankDetails } from './useBankDetails';

interface Props {
  open: boolean;
  existing?: OwnerBankDetails | null;
  onClose: () => void;
  onSaved: (details: OwnerBankDetails) => void;
}

/** Form where a bus owner enters the bank account that payouts are sent to. */
export default function BankDetailsModal({ open, existing, onClose, onSaved }: Props) {
  const [bankName, setBankName] = useState(existing?.bank_name ?? '');
  const [branch, setBranch] = useState(existing?.bank_branch ?? '');
  const [holder, setHolder] = useState(existing?.account_holder_name ?? '');
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const digits = cleanAccountNumber(account);
  const keepsSavedNumber = Boolean(existing?.configured) && digits === '';
  const valid = bankName.trim().length >= 2 && branch.trim().length >= 2 && holder.trim().length >= 2 && (keepsSavedNumber || /^\d{6,20}$/.test(digits));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.put<OwnerBankDetails>('/api/v1/owner/bank-details', {
        bank_name: bankName.trim(),
        bank_branch: branch.trim(),
        account_holder_name: holder.trim(),
        ...(keepsSavedNumber ? {} : { account_number: digits }),
      });
      setAccount('');
      onSaved(saved);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Bank details for payouts"
      onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{existing?.configured ? 'Cancel' : 'Remind me later'}</Button>
          <Button busy={busy} disabled={!valid} onClick={save}>Save bank details</Button>
        </>
      )}
    >
      <p className="mb-3 text-sm text-[#3c4860]">TapRide sends your earnings to this account. Check the details carefully.</p>
      <div className="space-y-3">
        <Field label="Bank name"><Input value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={100} autoComplete="off" /></Field>
        <Field label="Branch"><Input value={branch} onChange={(e) => setBranch(e.target.value)} maxLength={100} autoComplete="off" /></Field>
        <Field label="Account holder name"><Input value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={100} autoComplete="off" /></Field>
        <Field
          label="Account number"
          hint={existing?.configured ? `Saved account ${existing.account_number_masked}. Leave blank to keep it, or enter the full new number.` : '6 to 20 digits'}
        >
          <Input inputMode="numeric" value={account} onChange={(e) => setAccount(e.target.value.replace(/[^\d\s-]/g, ''))} maxLength={40} autoComplete="off" />
        </Field>
      </div>
      <Alert tone="error" className="mt-3">{error}</Alert>
    </Modal>
  );
}
