import * as satellite from 'satellite.js';

const TLE_URL = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=tle';
const CACHE_KEY = 'mimic.iss.tle';

let satrec = null;

/** Load the ISS TLE from CelesTrak, cached in localStorage for 6 hours. */
export async function loadTLE() {
  const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
  if (cached && Date.now() - cached.fetched < 6 * 3600e3) return useTLE(cached.l1, cached.l2);
  try {
    const text = await (await fetch(TLE_URL)).text();
    const lines = text.trim().split(/\r?\n/).map((l) => l.trim());
    const l1 = lines.find((l) => l.startsWith('1 '));
    const l2 = lines.find((l) => l.startsWith('2 '));
    if (!l1 || !l2) throw new Error('No TLE in response');
    localStorage.setItem(CACHE_KEY, JSON.stringify({ l1, l2, fetched: Date.now() }));
    return useTLE(l1, l2);
  } catch (err) {
    console.warn('TLE fetch failed; using a synthetic orbit', err);
    if (cached) return useTLE(cached.l1, cached.l2);
    return null;
  }
}

function useTLE(l1, l2) {
  satrec = satellite.twoline2satrec(l1, l2);
  return satrec;
}

/** ISS sub-point at a given time: { lat, lon (radians), alt (km), speed (km/s) }. */
export function issPosition(date = new Date()) {
  if (satrec) {
    const pv = satellite.propagate(satrec, date);
    if (pv.position) {
      const gmst = satellite.gstime(date);
      const geo = satellite.eciToGeodetic(pv.position, gmst);
      const v = pv.velocity;
      return { lat: geo.latitude, lon: geo.longitude, alt: geo.height, speed: Math.hypot(v.x, v.y, v.z), source: 'tle' };
    }
  }
  return syntheticPosition(date);
}

/** A circular 51.64° orbit so the globe still animates with no network. */
function syntheticPosition(date) {
  const period = 92.68 * 60;
  const t = date.getTime() / 1000;
  const u = ((t % period) / period) * 2 * Math.PI;
  const inc = (51.64 * Math.PI) / 180;
  const lat = Math.asin(Math.sin(inc) * Math.sin(u));
  const earthRot = (t / 86164) * 2 * Math.PI;
  const lon = Math.atan2(Math.cos(inc) * Math.sin(u), Math.cos(u)) - earthRot;
  return { lat, lon: wrapPi(lon), alt: 418, speed: 7.66, source: 'synthetic' };
}

/** Sample the ground track from `minutesBack` to `minutesAhead` around now. */
export function groundTrack(minutesBack = 45, minutesAhead = 95, stepSec = 30, now = new Date()) {
  const pts = [];
  for (let s = -minutesBack * 60; s <= minutesAhead * 60; s += stepSec) {
    pts.push({ ...issPosition(new Date(now.getTime() + s * 1000)), offset: s });
  }
  return pts;
}

const wrapPi = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
