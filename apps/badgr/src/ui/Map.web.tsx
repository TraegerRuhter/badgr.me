import type * as L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { isLive, mapIsDark } from '@alarmed/core';
import 'leaflet/dist/leaflet.css';
import { useSettings } from '../state/store';
import type { MapProps } from './Map';
import { T, useTheme } from './theme';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const spot = (at: L.LatLng): { lat: number; lng: number } => {
  const w = at.wrap();
  return { lat: Math.min(90, Math.max(-90, w.lat)), lng: w.lng };
};

export function Map({ places, onPlace, onPick, style, fit }: MapProps) {
  const t = useTheme();
  const s = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [lib, setLib] = useState<typeof L | null>(null);
  const [offline, setOffline] = useState(false);
  const calls = useRef({ onPlace, onPick });
  useEffect(() => {
    calls.current = { onPlace, onPick };
  });
  const dark = mapIsDark(s, t.color.dark);
  const pins = places.filter((p) => isLive(p) && !p.unplaced);

  useEffect(() => {
    let live = true;
    import('leaflet').then((m) => live && setLib((m as unknown as { default?: typeof L }).default ?? m), () => live && setOffline(true));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!lib || !box.current) return;
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;inset:0';
    box.current.append(el);
    const m = lib.map(el, { zoomControl: false, attributionControl: true }).setView([39.5, -98.35], 3);
    lib.control.zoom({ position: 'topright' }).addTo(m);
    m.attributionControl.setPrefix(false);
    lib.tileLayer(TILES, { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' })
      .on('tileerror', () => setOffline(true)).on('tileload', () => setOffline(false)).addTo(m);
    // The map goes round and round; the numbers must not. Past the date line it would count on to 190.
    m.on('click', (e) => calls.current.onPlace?.(spot(e.latlng)));
    layer.current = lib.layerGroup().addTo(m);
    map.current = m;
    const watch = new ResizeObserver(() => m.invalidateSize());
    watch.observe(el);
    return () => {
      watch.disconnect();
      map.current = null;
      layer.current = null;
      el.remove();
      // Closed in the middle of a zoom, Leaflet trips over its own missing pieces a moment later. So it's
      // let finish, and then told, in its own private words, that there's nothing left to animate.
      setTimeout(() => {
        m.remove();
        Object.assign(m, { _animatingZoom: false, _animateZoom: () => {}, setZoomAround: () => m });
      }, 600);
    };
  }, [lib]);
  const sign = JSON.stringify(pins.map((p) => [p.id, p.lat, p.lng, p.radius, p.name]));
  useEffect(() => {
    const g = layer.current;
    if (!lib || !g) return;
    g.clearLayers();
    for (const p of pins) {
      lib.circle([p.lat, p.lng], { radius: p.radius, color: t.color.accent, weight: 2, fillOpacity: 0.16 }).addTo(g);
      const icon = lib.divIcon({ className: '', iconSize: [34, 42], iconAnchor: [17, 40], html: `<svg width="34" height="42" viewBox="0 0 24 30"><path d="M12 29C17 22 21 17 21 11a9 9 0 1 0-18 0c0 6 4 11 9 18z" fill="${t.color.accent}" stroke="#101113" stroke-width="1.5"/><path d="M10 4.5h4l-.8 13h-2.4z" fill="#f4f2ea"/></svg>` });
      const mark = lib.marker([p.lat, p.lng], { icon, draggable: !!calls.current.onPlace, title: p.name, alt: p.name || 'Pin', keyboard: true }).addTo(g);
      mark.on('click', () => calls.current.onPick?.(p.id));
      mark.on('dragend', () => calls.current.onPlace?.(spot(mark.getLatLng())));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, sign, t.color.accent]);
  useEffect(() => {
    if (!lib || !map.current || !pins.length) return;
    const b = pins.reduce((all, p) => all.extend(lib.latLng(p.lat, p.lng).toBounds(p.radius * 2)), lib.latLngBounds([]));
    map.current.fitBounds(b, { padding: [28, 28], maxZoom: 17, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, fit]);

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: t.color.key, isolation: 'isolate' } as never, style]}>
      <style>{`.badgr-dark .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.86) saturate(.55)}.leaflet-container{background:transparent;font:inherit}.leaflet-control-attribution{background:${t.color.raised}cc!important;color:${t.color.quiet}!important;font-size:11px}.leaflet-control-attribution a{color:inherit!important}.leaflet-bar a{background:${t.color.raised}!important;color:${t.color.text}!important;border-color:${t.color.line}!important;width:44px!important;height:44px!important;line-height:44px!important;border-radius:0!important}.leaflet-bar{border:0!important;border-radius:0!important}`}</style>
      <div ref={box} className={dark ? 'badgr-dark' : ''} style={{ position: 'absolute', inset: 0 }} role="application" aria-label="Map" />
      {offline && <View pointerEvents="none" style={{ position: 'absolute', left: 10, bottom: 10, backgroundColor: t.color.raised, paddingHorizontal: 10, paddingVertical: 5, borderRadius: t.radius.small }}><T size="small">No map right now. The places still work.</T></View>}
    </View>
  );
}
