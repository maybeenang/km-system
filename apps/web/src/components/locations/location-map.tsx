import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

export type LocationMapPoint = {
  id: number;
  lat: string;
  lng: string;
  label?: string;
};

export function isValidLocationPoint(
  point: Pick<LocationMapPoint, "lat" | "lng">,
) {
  if (!point.lat.trim() || !point.lng.trim()) return false;
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export function LocationMap({
  points,
  showRoute = false,
}: {
  points: LocationMapPoint[];
  showRoute?: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const initialPoint = useRef(points.find(isValidLocationPoint));

  useEffect(() => {
    if (!element.current) return;
    const initial = initialPoint.current;
    if (!initial) return;
    const instance = L.map(element.current, { scrollWheelZoom: false }).setView(
      [Number(initial.lat), Number(initial.lng)],
      15,
    );
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const positions: L.LatLngExpression[] = [];
    for (const point of points) {
      const lat = Number(point.lat);
      const lng = Number(point.lng);
      if (!isValidLocationPoint(point)) continue;
      const position: L.LatLngExpression = [lat, lng];
      positions.push(position);
      const marker = L.circleMarker(position, {
        radius: 7,
        color: "#16150f",
        weight: 2,
        fillColor: "#ffc629",
        fillOpacity: 1,
      }).addTo(layer.current);
      if (point.label) {
        const text = document.createElement("span");
        text.textContent = point.label;
        marker.bindPopup(text);
      }
    }
    if (showRoute && positions.length > 1)
      L.polyline(positions, { color: "#16150f", weight: 3 }).addTo(
        layer.current,
      );
    if (positions.length === 1) map.current.setView(positions[0], 15);
    else if (positions.length > 1)
      map.current.fitBounds(L.latLngBounds(positions), {
        padding: [24, 24],
        maxZoom: 15,
      });
  }, [points, showRoute]);

  return (
    <div
      ref={element}
      role="region"
      aria-label={showRoute ? "Peta riwayat lokasi" : "Peta lokasi karyawan"}
      className="isolate h-72 w-full overflow-hidden rounded-[22px] border border-border"
    />
  );
}
