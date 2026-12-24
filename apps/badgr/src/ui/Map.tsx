import { AppleMaps } from 'expo-maps';
import { useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { isLive, mapIsDark, type Place } from '@alarmed/core';
import { useSettings } from '../state/store';
import { useTheme } from './theme';

export interface MapProps {
  places: readonly Place[];
  /** Move the pin by touching the map. */
  onPlace?: (at: { lat: number; lng: number }) => void;
  onPick?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
  /** Change this to bring everything back into view. */
  fit: string;
}

/** Far enough out to see everything, with a little room. */
export function frame(places: readonly Place[]): { lat: number; lng: number; zoom: number } | null {
  const pins = places.filter((p) => isLive(p) && !p.unplaced);
  if (!pins.length) return null;
  const pad = (p: Place) => p.radius / 111_000;
  const lat = [Math.min(...pins.map((p) => p.lat - pad(p))), Math.max(...pins.map((p) => p.lat + pad(p)))];
  const k = Math.max(0.05, Math.cos(((lat[0] + lat[1]) / 2 / 180) * Math.PI));
  const lng = [Math.min(...pins.map((p) => p.lng - pad(p) / k)), Math.max(...pins.map((p) => p.lng + pad(p) / k))];
  const span = Math.max((lat[1] - lat[0]) / k, lng[1] - lng[0], 0.002) * 1.5;
  return { lat: (lat[0] + lat[1]) / 2, lng: (lng[0] + lng[1]) / 2, zoom: Math.min(17, Math.max(2, Math.log2(360 / span))) };
}

export function Map({ places, onPlace, onPick, style, fit }: MapProps) {
  const t = useTheme();
  const s = useSettings();
  const ref = useRef<AppleMaps.MapView>(null);
  const dark = mapIsDark(s, t.color.dark);
  const pins = places.filter((p) => isLive(p) && !p.unplaced);
  const at = frame(pins);
  /** iOS follows this wherever it goes, so it stays put: a pin you move mustn't take the map along. */
  const [from] = useState(at);
  useEffect(() => {
    if (at) void ref.current?.setCameraPosition({ coordinates: { latitude: at.lat, longitude: at.lng }, zoom: at.zoom });
    // Only when asked to: following every small change would fight the person moving the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit]);
  return (
    <View style={style}>
      <AppleMaps.View
        ref={ref}
        style={{ flex: 1 }}
        colorScheme={dark ? AppleMaps.MapColorScheme.DARK : AppleMaps.MapColorScheme.LIGHT}
        cameraPosition={from ? { coordinates: { latitude: from.lat, longitude: from.lng }, zoom: from.zoom } : undefined}
        markers={pins.map((p) => ({ id: p.id, title: p.name, coordinates: { latitude: p.lat, longitude: p.lng }, tintColor: t.color.accent }))}
        circles={pins.map((p) => ({ id: p.id, center: { latitude: p.lat, longitude: p.lng }, radius: p.radius, color: `${t.color.accent}33`, lineColor: t.color.accent, lineWidth: 2 }))}
        properties={{ isMyLocationEnabled: true }}
        onMapClick={(e) => e.coordinates.latitude !== undefined && e.coordinates.longitude !== undefined && onPlace?.({ lat: e.coordinates.latitude, lng: e.coordinates.longitude })}
        onMarkerClick={(m) => m.id && onPick?.(m.id)}
      />
    </View>
  );
}
