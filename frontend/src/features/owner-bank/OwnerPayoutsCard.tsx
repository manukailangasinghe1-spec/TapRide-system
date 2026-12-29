import { api } from '../../lib/api';
import { dateTime, rs } from '../../lib/format';
import { useApi } from '../../lib/hooks';
import { Card, Loadable, StatusBadge, Table, Td } from '../../components/ui';

export interface PayoutRow {
  id: number; batch_ref: string; period_month: string; gross_amount: number; net_payout: number;
  status: string; bank_receipt_number: string | null; receipt_recorded_at: string | null; created_at: string | null;
}

/** Payout batches recorded for the signed-in owner, with the bank receipt number once paid. */
export default function OwnerPayoutsCard() {
  const state = useApi(() => api.get<{ items: PayoutRow[] }>('/api/v1/owner/payouts'));
  return (
    <Card title="Payouts" subtitle="Payments TapRide has recorded for you." className="print:hidden">
      <Loadable state={state}>
        {(r) => (
          <Table head={['Batch', 'Month', 'Gross', 'Net payout', 'Status', 'Receipt no.', 'Created']} empty={!r.items.length}>
            {r.items.map((p) => (
              <tr key={p.id}>
                <Td className="font-mono text-xs">{p.batch_ref}</Td>
                <Td>{p.period_month}</Td>
                <Td>{rs(p.gross_amount)}</Td>
                <Td>{rs(p.net_payout)}</Td>
                <Td><StatusBadge status={p.status} /></Td>
                <Td>{p.bank_receipt_number ?? <span className="text-xs text-[#6e7a91]">Pending</span>}</Td>
                <Td>{dateTime(p.created_at)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Loadable>
    </Card>
  );
}
