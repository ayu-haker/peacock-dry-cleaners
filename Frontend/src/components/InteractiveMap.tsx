import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface SecondaryPin {
  lat: number;
  lng: number;
  label?: string;
}

interface InteractiveMapProps {
  lat: number;
  lng: number;
  zoom?: number;
  heightClass?: string;
  interactive?: boolean;
  secondaryPin?: SecondaryPin | null;
  onChange?: (lat: number, lng: number) => void;
}

const PIN_ICON = L.divIcon({
  className: 'peacock-map-pin',
  html: `<svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 0C7.163 0 0 7.163 0 16c0 11.2 16 24 16 24s16-12.8 16-24C32 7.163 24.837 0 16 0z" fill="#0F5C56"/>
    <circle cx="16" cy="15" r="6" fill="#FFFFFF"/>
  </svg>`,
  iconSize: [32, 40],
  iconAnchor: [16, 40],
});

const RIDER_PIN_ICON = L.divIcon({
  className: 'peacock-rider-pin',
  html: `<svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 0C7.163 0 0 7.163 0 16c0 11.2 16 24 16 24s16-12.8 16-24C32 7.163 24.837 0 16 0z" fill="#D97706"/>
    <circle cx="16" cy="15" r="6" fill="#FFFFFF"/>
  </svg>`,
  iconSize: [32, 40],
  iconAnchor: [16, 40],
});

export function InteractiveMap({
  lat,
  lng,
  zoom = 15,
  heightClass = 'h-56',
  interactive = true,
  secondaryPin = null,
  onChange,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [routeMeta, setRouteMeta] = useState<{ distanceKm: string; etaMin: number } | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      icon: PIN_ICON,
      draggable: interactive,
    }).addTo(map);

    if (interactive) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onChangeRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      riderMarkerRef.current = null;
      routeLineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    const map = mapRef.current;
    markerRef.current.setLatLng([lat, lng]);

    if (!secondaryPin) {
      if (riderMarkerRef.current) {
        riderMarkerRef.current.remove();
        riderMarkerRef.current = null;
      }
      if (routeLineRef.current) {
        routeLineRef.current.remove();
        routeLineRef.current = null;
      }
      setRouteMeta(null);
      map.setView([lat, lng], zoom, { animate: true });
      return;
    }

    if (!riderMarkerRef.current) {
      riderMarkerRef.current = L.marker([secondaryPin.lat, secondaryPin.lng], {
        icon: RIDER_PIN_ICON,
        title: secondaryPin.label || 'Delivery Partner',
      }).addTo(map);
    } else {
      riderMarkerRef.current.setLatLng([secondaryPin.lat, secondaryPin.lng]);
    }

    const controller = new AbortController();
    const url = `https://router.project-osrm.org/route/v1/driving/${secondaryPin.lng},${secondaryPin.lat};${lng},${lat}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((res) => res.json())
      .then((data: { routes?: Array<{ distance: number; duration: number; geometry: { coordinates: [number, number][] } }> }) => {
        const route = data.routes?.[0];
        if (!route || !mapRef.current) return;

        const latLngs: [number, number][] = route.geometry.coordinates.map(([lon, la]) => [la, lon]);
        if (routeLineRef.current) {
          routeLineRef.current.setLatLngs(latLngs);
        } else {
          routeLineRef.current = L.polyline(latLngs, {
            color: '#000000',
            weight: 4,
            opacity: 0.88,
            lineJoin: 'round',
          }).addTo(mapRef.current);
        }

        setRouteMeta({
          distanceKm: (route.distance / 1000).toFixed(1),
          etaMin: Math.max(1, Math.round(route.duration / 60)),
        });

        mapRef.current.fitBounds(routeLineRef.current.getBounds(), { padding: [36, 36], maxZoom: 16 });
      })
      .catch(() => {
        if (!controller.signal.aborted && mapRef.current) {
          const bounds = L.latLngBounds([
            [lat, lng],
            [secondaryPin.lat, secondaryPin.lng],
          ]);
          mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
        }
      });

    return () => controller.abort();
  }, [lat, lng, zoom, secondaryPin?.lat, secondaryPin?.lng]);

  return (
    <div className="space-y-1">
      <div
        ref={containerRef}
        className={`w-full overflow-hidden rounded-xl border border-ink/15 ${heightClass}`}
        style={{ zIndex: 1 }}
      />
      {routeMeta ? (
        <div className="flex items-center justify-between text-xs font-semibold text-ink">
          <span>Route: {routeMeta.distanceKm} km</span>
          <span>Est. Drive: {routeMeta.etaMin} min</span>
        </div>
      ) : null}
    </div>
  );
}
