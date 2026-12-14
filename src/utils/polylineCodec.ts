/**
 * Google encoded-polyline format (5 decimals, ~1 m). Track coordinates are stored as plain JSON
 * for the data scripts; the build turns them into this compact string form and the app decodes
 * them on load, which makes the route data chunk several times smaller.
 * Points are [lon, lat] like the rest of the app.
 */

export function encodePolyline(points: [number, number][]): string {
  let out = '';
  let prevLat = 0;
  let prevLon = 0;
  const push = (value: number) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [lon, lat] of points) {
    const latE5 = Math.round(lat * 1e5);
    const lonE5 = Math.round(lon * 1e5);
    push(latE5 - prevLat);
    push(lonE5 - prevLon);
    prevLat = latE5;
    prevLon = lonE5;
  }
  return out;
}

export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    lon += next();
    points.push([Number((lon / 1e5).toFixed(5)), Number((lat / 1e5).toFixed(5))]);
  }
  return points;
}
