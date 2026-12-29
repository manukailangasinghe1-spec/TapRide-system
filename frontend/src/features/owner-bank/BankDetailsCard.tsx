import { useState } from 'react';
import { Alert, Button, Card, Loadable } from '../../components/ui';
import { dateTime } from '../../lib/format';
import BankDetailsModal from './BankDetailsModal';
import { useBankDetails } from './useBankDetails';

/** Saved payout bank details with an Edit button (account number masked). */
export default function BankDetailsCard() {
  const details = useBankDetails();
  const [editing, setEditing] = useState(false);

  return (
    <Card
      title="Payout bank details"
      subtitle="TapRide pays your earnings into this account."
      className="print:hidden"
      actions={<Button size="sm" variant="secondary" disabled={!details.data} onClick={() => setEditing(true)}>{details.data?.configured ? 'Edit' : 'Add'}</Button>}
    >
      <Loadable state={details}>
        {(d) => (d.configured ? (
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs font-bold text-[#6e7a91]">Bank</dt><dd>{d.bank_name}</dd></div>
            <div><dt className="text-xs font-bold text-[#6e7a91]">Branch</dt><dd>{d.bank_branch}</dd></div>
            <div><dt className="text-xs font-bold text-[#6e7a91]">Account holder</dt><dd>{d.account_holder_name}</dd></div>
            <div>
              <dt className="text-xs font-bold text-[#6e7a91]">Account number</dt>
              <dd>{d.account_number_masked}{d.bank_details_updated_at ? <span className="block text-xs text-[#6e7a91]">Updated {dateTime(d.bank_details_updated_at)}</span> : null}</dd>
            </div>
          </dl>
        ) : <Alert tone="warning">You have not added bank details yet. Payouts cannot be sent until you do.</Alert>)}
      </Loadable>
      {editing && (
        <BankDetailsModal
          open
          existing={details.data}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            details.setData(saved);
            setEditing(false);
          }}
        />
      )}
    </Card>
  );
}
