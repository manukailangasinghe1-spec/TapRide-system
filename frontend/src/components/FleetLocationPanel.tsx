import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useOnline } from '../lib/hooks';
import type { BusLocation, RouteInfo } from '../lib/types';
import { summarizeBusLocations } from './fleetLocationSummary';
import { Alert, Badge, Select, Spinner } from './ui';

const LiveBusMap = lazy(() => import('./LiveBusMap'));

/**
 * Shared polling live fleet map panel used by both Bus Owner and Admin views.
 */
export default function FleetLocationPanel({
  endpoint,
  routes,
  heightClass = 'h-80 sm:h-96',
}: {
  endpoint: string;
  routes?: RouteInfo[];
  heightClass?: string;
}) {
  const online = useOnline();
  const [routeId, setRouteId] = useState<string>('');
  const [buses, setBuses] = useState<BusLocation[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!online) return undefined;
    let active = true;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      api.get<{ items: BusLocation[] }>(endpoint, routeId ? { route_id: Number(routeId) } : undefined)
        .then((r) => {
          if (!active) return;
          setBuses(r.items);
          setError(null);
        })
        .catch(() => active && setError('Could not load live bus locations right now.'));
    };
    load();
    const id = window.setInterval(load, 15_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [endpoint, routeId, online]);

  const counts = summarizeBusLocations(buses);
  const selectedStages = routes?.find((r) => String(r.id) === routeId)?.stages ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge color="green">{counts.live} live</Badge>
          <Badge color="amber">{counts.stale} stale (&gt; 60s)</Badge>
          <Badge color="slate">{counts.noGps} no GPS yet</Badge>
        </div>
        {routes && routes.length > 0 && (
          <div className="w-56 max-w-full">
            <Select aria-label="Filter by route" value={routeId} onChange={(e) => setRouteId(e.target.value)}>
              <option value="">All routes</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.route_code} · {r.name}</option>)}
            </Select>
          </div>
        )}
      </div>
      {!online && <Alert tone="warning">Offline — live location updates are paused until the connection returns.</Alert>}
      {error && <Alert tone="warning">{error}</Alert>}
      {counts.live === 0 && counts.stale === 0 && online && !error && (
        <p className="text-xs text-[#6e7a91]">No buses have reported GPS coordinates yet. Enable &ldquo;Auto Stage (GPS)&rdquo; on a conductor device to see live positions.</p>
      )}
      <Suspense fallback={<Spinner />}>
        <LiveBusMap key={routeId || 'all'} stages={selectedStages} buses={buses} heightClass={heightClass} />
      </Suspense>
    </div>
  );
}
