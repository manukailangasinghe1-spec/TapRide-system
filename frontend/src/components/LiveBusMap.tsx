import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { BusLocation, Stage } from '../lib/types';

function esc(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch
  ));
}

function relativeTime(iso: string | null): string {
  if (!iso) return 'No location yet';
  const sec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.round(min / 60)}h ago`;
}

/**
 * Reusable Leaflet + OpenStreetMap view for route stages and live/stale buses.
 * Uses circle markers and div icons to avoid bundled PNG path issues under Vite.
 */
export default function LiveBusMap({
  stages = [],
  buses,
  heightClass = 'h-72 sm:h-80',
}: {
  stages?: Stage[];
  buses: BusLocation[];
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [8.15, 80.65], // North Central Province default
      zoom: 9,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: [number, number][] = [];

    const geoStages = stages
      .filter((s) => s.is_active && s.latitude != null && s.longitude != null)
      .sort((a, b) => a.stage_order - b.stage_order);

    if (geoStages.length >= 2) {
      L.polyline(
        geoStages.map((s) => [s.latitude!, s.longitude!] as [number, number]),
        { color: '#2156e8', weight: 3, opacity: 0.55, dashArray: '6 6' },
      ).addTo(layer);
    }

    for (const s of geoStages) {
      const pt: [number, number] = [s.latitude!, s.longitude!];
      bounds.push(pt);
      L.circleMarker(pt, {
        radius: 6,
        color: '#2156e8',
        fillColor: '#ffffff',
        fillOpacity: 1,
        weight: 2,
      })
        .bindPopup(`<b>${esc(s.stage_order)}. ${esc(s.name)}</b>`)
        .addTo(layer);
    }

    for (const b of buses) {
      if (b.latitude == null || b.longitude == null) continue;
      const pt: [number, number] = [b.latitude, b.longitude];
      bounds.push(pt);
      const bg = b.is_live ? '#13955a' : '#6e7a91';
      const icon = L.divIcon({
        className: 'tapride-bus-marker',
        html: `<div style="background:${bg};color:#fff;font-size:11px;font-weight:800;padding:3px 7px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.28);white-space:nowrap;">${esc(b.plate_number)}</div>`,
        iconSize: [72, 24],
        iconAnchor: [36, 12],
      });
      const source = b.current_stage_source ? ` (${esc(b.current_stage_source.toUpperCase())})` : '';
      const accuracy = b.accuracy_m != null ? `<br/>Accuracy: &plusmn;${Math.round(b.accuracy_m)} m` : '';
      const route = b.route_code ? `<br/>Route: ${esc(b.route_code)}` : '';
      L.marker(pt, { icon })
        .bindPopup(
          `<b>${esc(b.plate_number)}</b> · ${b.is_live ? 'Live' : 'Stale'}` +
            `${route}` +
            `<br/>Stage: ${esc(b.current_stage_name ?? '—')}${source}` +
            `${accuracy}` +
            `<br/>Updated: ${esc(relativeTime(b.last_location_at))}`,
        )
        .addTo(layer);
    }

    if (bounds.length > 0 && !fittedRef.current) {
      map.fitBounds(L.latLngBounds(bounds).pad(0.2), { maxZoom: 14 });
      fittedRef.current = true;
    }
  }, [stages, buses]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-xl border border-[#e4eaf3] ${heightClass}`}
      aria-label="Live bus map"
    />
  );
}
