const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;

function locationFeatureCollection(event) {
  const features = [];
  if (!['fix', 'stale'].includes(event.status) ||
      ![event.lon, event.lat, event.accuracyM, event.ageMs].every(Number.isFinite) ||
      Math.abs(event.lon) > 180 || Math.abs(event.lat) > 90 ||
      event.accuracyM < 0 || event.accuracyM > 50000 || event.ageMs < 0) {
    return { type: 'FeatureCollection', features };
  }
  const { lon, lat, accuracyM, status } = event;
  const point = [lon, lat];
  if (accuracyM > 0) {
    const distance = accuracyM / EARTH_RADIUS_M;
    const phi = lat * RAD;
    const ring = Array.from({ length: 48 }, (_, i) => {
      const angle = -i / 48 * 2 * Math.PI;
      const phi2 = Math.asin(Math.sin(phi) * Math.cos(distance) +
        Math.cos(phi) * Math.sin(distance) * Math.cos(angle));
      const lambda = Math.atan2(Math.sin(angle) * Math.sin(distance) * Math.cos(phi),
        Math.cos(distance) - Math.sin(phi) * Math.sin(phi2));
      return [lon + lambda / RAD, phi2 / RAD];
    });
    ring.push(ring[0]);
    features.push({ type: 'Feature', properties: { status },
      geometry: { type: 'Polygon', coordinates: [ring] } });
  }
  features.push({ type: 'Feature', properties: { status },
    geometry: { type: 'Point', coordinates: point } });
  return { type: 'FeatureCollection', features };
}

