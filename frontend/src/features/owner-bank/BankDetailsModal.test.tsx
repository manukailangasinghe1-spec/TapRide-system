import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../lib/api';
import BankDetailsModal from './BankDetailsModal';

const saved = {
  configured: true, bank_name: 'Bank of Ceylon', bank_branch: 'Polonnaruwa',
  account_holder_name: 'Alpha Transport', account_number_masked: '****9012',
};
const saveButton = () => screen.getByRole('button', { name: 'Save bank details' }) as HTMLButtonElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('edits saved details without asking for the account number again', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({ ...saved, bank_branch: 'Kandy' });
  const onSaved = vi.fn();
  render(<BankDetailsModal open existing={saved} onClose={() => {}} onSaved={onSaved} />);

  fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'Kandy' } });
  expect(saveButton().disabled).toBe(false);
  fireEvent.click(saveButton());

  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(put).toHaveBeenCalledWith('/api/v1/owner/bank-details', {
    bank_name: 'Bank of Ceylon', bank_branch: 'Kandy', account_holder_name: 'Alpha Transport',
  });
});

it('still needs a valid number when one is typed or none is saved', () => {
  const { unmount } = render(<BankDetailsModal open existing={saved} onClose={() => {}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText(/^Account number/), { target: { value: '123' } });
  expect(saveButton().disabled).toBe(true);
  unmount();

  render(<BankDetailsModal open existing={{ configured: false }} onClose={() => {}} onSaved={() => {}} />);
  for (const label of ['Bank name', 'Branch', 'Account holder name']) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'Something' } });
  }
  expect(saveButton().disabled).toBe(true);
});
