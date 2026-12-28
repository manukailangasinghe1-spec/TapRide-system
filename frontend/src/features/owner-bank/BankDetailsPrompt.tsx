import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { getToken } from '../../lib/api';
import { Button } from '../../components/ui';
import BankDetailsModal from './BankDetailsModal';
import { useBankDetails } from './useBankDetails';

const DISMISSED_KEY = 'tapride.bankPromptDismissedFor';

/** The pop-up is dismissed per sign-in: a new login gets a new token, so it appears again. */
function dismissedForThisLogin(): boolean {
  try {
    const token = getToken();
    return Boolean(token) && sessionStorage.getItem(DISMISSED_KEY) === token;
  } catch {
    return false;
  }
}

function rememberDismissed() {
  try {
    const token = getToken();
    if (token) sessionStorage.setItem(DISMISSED_KEY, token);
  } catch {
    // Storage can be unavailable; the pop-up then simply shows again next time.
  }
}

/**
 * Asks a bus owner to add payout bank details. The pop-up opens on each sign-in until the
 * details are saved; a banner stays on the dashboard in between.
 */
export default function BankDetailsPrompt() {
  const details = useBankDetails();
  const [closed, setClosed] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const missing = details.data !== null && !details.data.configured;
  const open = manualOpen || (missing && !closed && !dismissedForThisLogin());
  if (!missing && !manualOpen) return null;

  const close = () => {
    rememberDismissed();
    setClosed(true);
    setManualOpen(false);
  };

  return (
    <>
      {missing && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-xs font-semibold text-[#8a5a00]">
          <span className="flex items-center gap-2"><Landmark className="h-4 w-4" aria-hidden="true" /> Add your bank details to receive payouts.</span>
          <Button size="sm" variant="secondary" onClick={() => setManualOpen(true)}>Add now</Button>
        </div>
      )}
      <BankDetailsModal
        open={open}
        existing={details.data}
        onClose={close}
        onSaved={(saved) => {
          details.setData(saved);
          close();
        }}
      />
    </>
  );
}
