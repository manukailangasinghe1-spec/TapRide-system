import { Link } from 'react-router-dom';
import { LocateFixed, QrCode, ScanLine, Ticket } from 'lucide-react';
import { api } from '../../lib/api';
import { dateTime, rs, timeOnly } from '../../lib/format';
import { useApi } from '../../lib/hooks';
import type { JourneyPayload } from '../../lib/types';
import { Alert, Badge, Button, Card, Empty, Loadable, PageHeader, Stat, StatusBadge } from '../../components/ui';
import StageSelector from './StageSelector';
import { useConductorDashboard, type Activity } from './useConductor';
import { gpsStatusMeta, useGpsTracker } from './useGpsTracker';

export default function ConductorHome() {
  const dash = useConductorDashboard();
  const open = useApi(() => api.get<{ items: (JourneyPayload & { passenger: string })[] }>('/api/v1/conductor/open-journeys'));
  const hasBus = Boolean(dash.data?.assigned && dash.data?.bus && dash.data?.route);
  const gps = useGpsTracker({ activeBus: hasBus, onStageChanged: () => dash.reload() });
  const gpsBadge = gpsStatusMeta(gps.state, gps.lastReport?.accuracy_m ?? dash.data?.bus?.last_gps_accuracy_m);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Loadable state={dash}>
        {(d) => !d.assigned || !d.bus || !d.route ? (
          <Alert tone="warning">{d.message ?? 'You are not assigned to a bus today. Ask your bus owner to assign you.'}</Alert>
        ) : (
          <>
            <PageHeader
              title={`Bus ${d.bus.plate_number}`}
              subtitle={`${d.route.route_code} · ${d.route.name}${d.shift ? ` · Shift ${d.shift}` : ''}${d.driver ? ` · Driver ${d.driver.name}` : ''}`}
              actions={<Button variant="secondary" size="sm" onClick={() => { dash.reload(); open.reload(); }}>Refresh</Button>}
            />
            <Card>
              <StageSelector
                route={d.route}
                currentStageId={d.bus.current_stage_id}
                stageSource={d.bus.current_stage_source}
                onChanged={() => dash.reload()}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f5f8fd] px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <LocateFixed className="h-4 w-4 text-[#2156e8]" />
                  <span className="font-bold text-[#3c4860]">Auto Stage (GPS)</span>
                  <Badge color={gpsBadge.color}>{gpsBadge.label}</Badge>
                  {gps.lastReport?.nearest_stage_name && gps.lastReport.distance_m !== null && (
                    <span className="text-[#6e7a91]">
                      Nearest: {gps.lastReport.nearest_stage_name} ({Math.round(gps.lastReport.distance_m)} m)
                    </span>
                  )}
                  {(gps.lastReport?.last_location_at ?? d.bus.last_location_at) && (
                    <span className="text-[#6e7a91]">
                      Updated {timeOnly((gps.lastReport?.last_location_at ?? d.bus.last_location_at)!)}
                    </span>
                  )}
                </div>
                <Button size="sm" variant={gps.enabled ? 'secondary' : 'primary'} onClick={() => gps.setEnabled(!gps.enabled)}>
                  {gps.enabled ? 'Turn GPS off' : 'Enable GPS'}
                </Button>
              </div>
              {gps.error && <Alert tone="warning" className="mt-2">{gps.error}</Alert>}
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <Link to="/conductor/bus-qr"><Button className="w-full"><QrCode className="h-4 w-4" /> Show Entry/Exit QR</Button></Link>
                <Link to="/conductor/assist"><Button variant="secondary" className="w-full"><ScanLine className="h-4 w-4" /> Assist passenger</Button></Link>
                <Link to="/conductor/cash"><Button variant="secondary" className="w-full"><Ticket className="h-4 w-4" /> Cash ticket</Button></Link>
              </div>
            </Card>
            {d.summary && (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Digital fares today" value={rs(d.summary.digital_fares, false)} hint={`${d.summary.digital_journeys} journeys`} />
                <Stat label="Cash today" value={rs(d.summary.cash_fares, false)} hint={`${d.summary.cash_tickets} tickets`} />
                <Stat label="Passengers" value={d.summary.passengers} />
                <Stat label="On board now" value={d.summary.open_journeys} tone={d.summary.open_journeys ? 'amber' : undefined} />
              </div>
            )}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Passengers on board" subtitle="Open TapRide journeys on this bus">
                {open.data?.items.length ? (
                  <ul className="divide-y divide-[#eef2f7] text-sm">
                    {open.data.items.map((j) => (
                      <li key={j.id} className="flex items-center justify-between gap-2 py-2">
                        <span><b>{j.passenger}</b><br /><span className="text-xs text-[#6e7a91]">From {j.entry_stage.name} · {timeOnly(j.entry_time)}</span></span>
                        <Badge color="blue">{rs(j.hold_amount, false)} held</Badge>
                      </li>
                    ))}
                  </ul>
                ) : <Empty title="No open journeys" />}
              </Card>
              <Card title="Recent activity">
                <ActivityList items={d.recent} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </div>
  );
}

export function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return <Empty title="Nothing recorded yet today" />;
  return (
    <ul className="divide-y divide-[#eef2f7] text-sm">
      {items.map((a) => (
        <li key={a.id} className="flex items-start justify-between gap-2 py-2">
          <span>
            <b>{a.title}</b> <span className="text-xs text-[#6e7a91]">{a.type}</span>
            <br /><span className="text-xs text-[#6e7a91]">{a.detail} · {dateTime(a.occurred_at)}</span>
          </span>
          <span className="text-right">
            {a.amount !== null && <b className="block">{rs(a.amount, false)}</b>}
            <StatusBadge status={a.status} />
          </span>
        </li>
      ))}
    </ul>
  );
}
