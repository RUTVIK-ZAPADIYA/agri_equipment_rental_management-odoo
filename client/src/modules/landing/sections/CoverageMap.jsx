import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const india = [22.5, 79];
export default function CoverageMap({ points, onSelect }) {
  const node = useRef(null);
  const map = useRef(null);
  useEffect(() => {
    const instance = L.map(node.current, {
      center: india,
      zoom: 5,
      minZoom: 4,
      maxZoom: 14,
      scrollWheelZoom: false, // never trap page scrolling
      zoomControl: false,
    });
    L.control.zoom({ position: 'topright' }).addTo(instance);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(instance);
    map.current = instance;
    return () => instance.remove();
  }, []);
  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current);
    for (const point of points)
      L.marker(point.position, {
        title: point.name,
        alt: point.name,
        icon: L.divIcon({
          className: 'cv-marker',
          html: point.count > 1 ? `<b>${point.count}</b>` : '<b></b>',
          iconSize: [38, 38],
        }),
      })
        .on('click', () => onSelect(point))
        .addTo(layer);
    if (points.length)
      map.current.fitBounds(L.latLngBounds(points.map((p) => p.position)), {
        padding: [70, 70],
        maxZoom: 10,
      });
    return () => layer.remove();
  }, [points, onSelect]);
  return <div className="cv-map" ref={node} aria-label="Service area map" />;
}
