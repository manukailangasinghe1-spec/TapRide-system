import { useState } from 'react';
import { Download } from 'lucide-react';
import { api, errorText } from '../../lib/api';
import { dateTime, rs, todayLocal } from '../../lib/format';
import { useApi, type AsyncState } from '../../lib/hooks';
import { Alert, Button, Card, Field, Input, Loadable, Modal, PageHeader, Select, Stat, StatusBadge, Table, Tabs, Td } from '../../components/ui';
import { SettlementView, type Settlement } from '../owner/SettlementPage';

interface OwnerRow { id: number; business_name: string; status: string }
interface AdminBankDetails {
  configured: boolean; bank_name?: string; bank_branch?: string; account_holder_name?: string; account_number?: string;
}
interface Payout {
  id: number; batch_ref: string; owner_id: number; period_month: string; gross_amount: number; commission_amount: number;
  tax_amount: number; net_payout: number; bank_account: string; status: string; gateway_reference: string | null;
  bank_receipt_number: string | null; receipt_recorded_at: string | null; created_at: string | null;
}
interface TaxReport {
  period_month: string; settlement_count: number; total_gross: number; total_commission: number; total_tax: number;
  total_net_payout: number; tax_rate: number; commission_rate: number; csv_export: string; settlements: Payout[];
}

const thisMonth = () => todayLocal().slice(0, 7);

/**
 * Operator settlement review (FR-25 data) and the TAP-98 payout batch record.
 * Recording a payout does not move money: the batch stays PROCESSING until the
 * payout provider's webhook reports COMPLETED or FAILED. The payout goes to the bank details the
 * operator saved; after paying, the administrator records the bank receipt number on the batch.
 */
export default function PayoutsPage() {
  const owners = useApi(() => api.get<{ items: OwnerRow[] }>('/api/v1/admin/owners', { status: 'approved' }));
  const [ownerId, setOwnerId] = useState<number | ''>('');
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('monthly');
  const [anchor, setAnchor] = useState(todayLocal());
  const owner = ownerId || owners.data?.items[0]?.id || null;
  const bank = useApi(() => (owner ? api.get<AdminBankDetails>(`/api/v1/admin/owners/${owner}/bank-details`) : Promise.resolve({ configured: false } as AdminBankDetails)), [owner]);
  const summary = useApi(() => (owner ? api.get<Settlement>(`/api/v1/admin/owners/${owner}/settlement`, { period, anchor }) : Promise.resolve(null as unknown as Settlement)), [owner, period, anchor]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader title="Operator settlements & payouts" subtitle="Review revenue per operator, record payout batches and export the monthly tax report." />
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Operator">
            <Select value={owner ?? ''} onChange={(e) => setOwnerId(e.target.value ? Number(e.target.value) : '')}>
              {owners.data?.items.map((o) => <option key={o.id} value={o.id}>{o.business_name}</option>)}
            </Select>
          </Field>
          <Field label="Period"><Tabs value={period} onChange={setPeriod} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} /></Field>
          <Field label="Any date in the period"><Input type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} /></Field>
        </div>
      </Card>
      {owner ? <Loadable state={summary}>{(s) => (s ? <SettlementView s={s} /> : null)}</Loadable> : <Alert tone="info">No approved operators yet.</Alert>}
      {owner && <BankDetailsPanel state={bank} />}
      {owner && <DisburseForm ownerId={owner} bankReady={Boolean(bank.data?.configured)} suggested={period === 'monthly' ? summary.data?.totals.total_revenue : undefined} />}
      <TaxReportCard />
    </div>
  );
}

/** Bank details of the selected operator, shown so the administrator knows where to pay. */
function BankDetailsPanel({ state }: { state: AsyncState<AdminBankDetails> }) {
  return (
    <Card title="Operator bank details" subtitle="Entered by the operator. Viewing is recorded in the audit log.">
      <Loadable state={state}>
        {(d) => (d.configured ? (
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs font-bold text-[#6e7a91]">Bank</dt><dd>{d.bank_name}</dd></div>
            <div><dt className="text-xs font-bold text-[#6e7a91]">Branch</dt><dd>{d.bank_branch}</dd></div>
            <div><dt className="text-xs font-bold text-[#6e7a91]">Account holder</dt><dd>{d.account_holder_name}</dd></div>
            <div><dt className="text-xs font-bold text-[#6e7a91]">Account number</dt><dd className="font-mono">{d.account_number}</dd></div>
          </dl>
        ) : <Alert tone="warning">This operator has not added bank details yet. A payout batch cannot be recorded until they do.</Alert>)}
      </Loadable>
    </Card>
  );
}

function DisburseForm({ ownerId, suggested, bankReady }: { ownerId: number; suggested?: number; bankReady: boolean }) {
  const [month, setMonth] = useState(thisMonth());
  const [gross, setGross] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Payout | null>(null);

  const submit = async () => {
    if (!window.confirm(`Record a payout batch of ${rs(Number(gross))} gross for ${month}?`)) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.post<Payout>('/api/v1/admin/settlements/disburse', { owner_id: ownerId, gross_amount: Number(gross), period_month: month }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Record payout batch" subtitle="Calculates the 5% platform commission and 2% levy (TAP-98 rates). The batch stays PROCESSING until the payout provider confirms it.">
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
        <Field label="Gross amount (Rs.)" hint={suggested !== undefined ? `Selected month revenue: ${rs(suggested)}` : undefined}>
          <Input inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Button busy={busy} disabled={!(Number(gross) > 0) || !bankReady} onClick={submit}>Record batch</Button>
      </div>
      <Alert tone="error" className="mt-3">{error}</Alert>
      {result && (
        <Alert tone="success" className="mt-3">
          Batch <b>{result.batch_ref}</b> recorded: gross {rs(result.gross_amount)}, commission {rs(result.commission_amount)}, levy {rs(result.tax_amount)}, net {rs(result.net_payout)} — status {result.status}.
        </Alert>
      )}
    </Card>
  );
}

function TaxReportCard() {
  const [month, setMonth] = useState(thisMonth());
  const state = useApi(() => api.get<TaxReport>('/api/v1/admin/settlements/tax-report', { period_month: month }), [month]);
  const [receiptFor, setReceiptFor] = useState<Payout | null>(null);
  const download = (r: TaxReport) => {
    const url = URL.createObjectURL(new Blob([r.csv_export], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `tapride-tax-report-${r.period_month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Card title="Monthly tax report" actions={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />}>
      <Loadable state={state}>
        {(r) => (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Batches" value={r.settlement_count} />
              <Stat label="Gross" value={rs(r.total_gross)} />
              <Stat label="Commission + levy" value={rs(r.total_commission + r.total_tax)} />
              <Stat label="Net paid out" value={rs(r.total_net_payout)} tone="green" />
            </div>
            <div className="mt-3">
              <Table head={['Batch', 'Operator', 'Gross', 'Net', 'Status', 'Receipt no.', 'Created']} empty={!r.settlements.length}>
                {r.settlements.map((p) => (
                  <tr key={p.id}><Td className="font-mono text-xs">{p.batch_ref}</Td><Td>#{p.owner_id}</Td><Td>{rs(p.gross_amount)}</Td><Td>{rs(p.net_payout)}</Td><Td><StatusBadge status={p.status} /></Td><Td><ReceiptCell p={p} onRecord={setReceiptFor} /></Td><Td>{dateTime(p.created_at)}</Td></tr>
                ))}
              </Table>
            </div>
            <Button variant="secondary" className="mt-3" disabled={!r.settlement_count} onClick={() => download(r)}><Download className="h-4 w-4" /> Download CSV</Button>
            {receiptFor && <ReceiptModal payout={receiptFor} onClose={() => setReceiptFor(null)} onSaved={() => { setReceiptFor(null); state.reload(); }} />}
          </>
        )}
      </Loadable>
    </Card>
  );
}

function ReceiptCell({ p, onRecord }: { p: Payout; onRecord: (p: Payout) => void }) {
  if (p.bank_receipt_number) return <span>{p.bank_receipt_number}</span>;
  if (p.status === 'FAILED') return <span className="text-xs text-[#6e7a91]">-</span>;
  return <Button size="sm" variant="secondary" onClick={() => onRecord(p)}>Record receipt</Button>;
}

/** The administrator types the bank receipt / transfer reference after paying the operator. */
function ReceiptModal({ payout, onClose, onSaved }: { payout: Payout; onClose: () => void; onSaved: () => void }) {
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = receipt.trim();
  const valid = /^[A-Za-z0-9][A-Za-z0-9/-]{3,59}$/.test(value);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/v1/admin/settlements/${payout.id}/receipt`, { bank_receipt_number: value });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Record bank receipt"
      onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button busy={busy} disabled={!valid} onClick={save}>Save receipt</Button>
        </>
      )}
    >
      <p className="mb-3 text-sm text-[#3c4860]">Batch <b>{payout.batch_ref}</b>: net payout {rs(payout.net_payout)}.</p>
      <Field label="Bank receipt / reference number" hint="4 to 60 characters: letters, digits, - or /. It can only be recorded once.">
        <Input value={receipt} onChange={(e) => setReceipt(e.target.value)} maxLength={60} autoComplete="off" />
      </Field>
      <Alert tone="error" className="mt-3">{error}</Alert>
    </Modal>
  );
}
