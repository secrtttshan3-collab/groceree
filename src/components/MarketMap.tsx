import type { LayerGroup } from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { TILE_CREDIT, TILE_URL } from '../config';
import { useT } from '../i18n';
import type { LatLng } from '../types';

/** Pins carry a number and never a name, because Leaflet writes what it is given as HTML. */
export interface Pin { id: string; at: LatLng; n?: number }
interface Props {
  market: LatLng;
  pins: Pin[];
  chosen?: string | null;
  within?: number; // metres: shows and marks this circle around the market instead of fitting the pins
  onPin?: (id: string) => void;
  onTap?: (at: LatLng) => void;
}

// Leaflet is fetched only when a map is opened.
const loadLeaflet = async () => (await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]))[0].default;
type Leaflet = Awaited<ReturnType<typeof loadLeaflet>>;

export function MarketMap({ market, pins, chosen, within, onPin, onTap }: Props) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ L: Leaflet; layer: LayerGroup } | null>(null);
  const [failed, setFailed] = useState(false);
  const now = useRef({ pins, onPin, onTap }); // what the map's own handlers read
  useEffect(() => { now.current = { pins, onPin, onTap }; });

  const { lat, lng } = market;
  const zoomInTitle = t('zoomIn');
  const zoomOutTitle = t('zoomOut');
  useEffect(() => {
    let live = true;
    let close = () => {};
    loadLeaflet().then(L => {
      if (!live) return;
      const map = L.map(box.current!, { attributionControl: false, zoomControl: false });
      close = () => map.remove();
      L.control.zoom({ zoomInTitle, zoomOutTitle }).addTo(map);
      // The view never follows the shopper, because the pictures asked for would give their location away.
      if (within) map.fitBounds(L.latLng({ lat, lng }).toBounds(within * 2));
      else map.fitBounds(now.current.pins.map(p => [p.at.lat, p.at.lng]), { maxZoom: 16, padding: [32, 32] });
      if (within) L.circle({ lat, lng }, { radius: within, interactive: false, fill: false, color: '#111' }).addTo(map);
      L.tileLayer(TILE_URL, { maxZoom: 19 }).on('tileerror', () => setFailed(true)).addTo(map);
      map.on('click', e => now.current.onTap?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
      setReady({ L, layer: L.layerGroup().addTo(map) });
    }).catch(e => { console.error(e); if (live) setFailed(true); });
    return () => { live = false; setReady(null); close(); };
  }, [lat, lng, within, zoomInTitle, zoomOutTitle]);

  useEffect(() => {
    if (!ready) return;
    const { L, layer } = ready;
    layer.clearLayers();
    for (const { id, at, n } of pins) {
      const icon = L.divIcon({ className: id === chosen ? 'pin chosen' : 'pin', iconSize: [48, 48], html: String(n ?? '•') });
      // The list beside the map is the way in for keyboards and screen readers.
      L.marker(at, { icon, keyboard: false, interactive: !!now.current.onPin, zIndexOffset: id === chosen ? 1000 : 0 })
        .on('click', () => now.current.onPin?.(id)).addTo(layer);
    }
  }, [ready, pins, chosen]);

  return (
    <>
      {/* Above the map: below it, the credit can be off the screen. */}
      <a className="button quiet credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{TILE_CREDIT}</a>
      <div ref={box} className="map" role="group" aria-label={t('tabMap')} />
      {failed && <p role="alert" className="banner">{t('mapFailed')}</p>}
    </>
  );
}
