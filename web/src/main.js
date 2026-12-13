import './ui/style.css';
import { Stage } from './scene/stage.js';
import { telemetry } from './telemetry/stream.js';
import { SYSTEMS } from './telemetry/systems.js';
import * as overview from './pages/overview.js';
import * as orbit from './pages/orbit.js';
import * as eps from './pages/eps.js';
import * as system from './pages/system.js';

const stageEl = document.getElementById('stage');
const pageEl = document.getElementById('page');
const navEl = document.getElementById('nav');
const stage = new Stage(stageEl);

const ROUTES = {
  '': { label: 'ISS', badge: '3D', page: overview },
  orbit: { label: 'Orbit', badge: 'ORB', page: orbit },
  eps: { label: 'Power', badge: 'EPS', page: eps },
};

// Nav
const navItems = [
  ['', ROUTES[''].badge, ROUTES[''].label],
  ['orbit', ROUTES.orbit.badge, ROUTES.orbit.label],
  null,
  ...SYSTEMS.map((s) => [s.id, s.short, s.name.split(/[ ,&]/)[0]]),
];
for (const item of navItems) {
  if (!item) {
    navEl.append(Object.assign(document.createElement('div'), { className: 'nav-sep' }));
    continue;
  }
  const [id, badge, label] = item;
  const a = document.createElement('a');
  a.className = 'nav-item';
  a.href = `#/${id}`;
  a.dataset.route = id;
  a.innerHTML = `<span class="badge">${badge}</span><span>${label}</span>`;
  navEl.append(a);
}

let cleanup = null;
function route() {
  const id = location.hash.replace(/^#\/?/, '');
  cleanup?.();
  cleanup = null;
  stage.unmount();
  pageEl.replaceChildren();
  pageEl.className = '';

  const r = ROUTES[id];
  const sys = SYSTEMS.find((s) => s.id === id);
  const mod = r?.page ?? (sys ? system : overview);
  stageEl.style.visibility = mod === system ? 'hidden' : 'visible';
  cleanup = mod.mount({ stage, page: pageEl, system: sys }) ?? null;

  for (const a of navEl.querySelectorAll('.nav-item')) a.classList.toggle('active', a.dataset.route === (r || sys ? id : ''));
}
window.addEventListener('hashchange', route);

// Top bar
const pill = (el, cls, text) => {
  el.className = `pill ${cls}`;
  el.lastElementChild.textContent = text;
};
const feedPill = document.getElementById('feed-pill');
const signalPill = document.getElementById('signal-pill');
telemetry.addEventListener('status', (e) => {
  pill(feedPill, e.detail === 'live' ? 'good' : e.detail === 'simulated' ? 'warn' : '', e.detail === 'live' ? 'Live feed' : e.detail === 'simulated' ? 'Simulated' : 'Connecting');
});
telemetry.addEventListener('signal', (e) => {
  pill(signalPill, e.detail === 'aos' ? 'good' : 'bad', e.detail === 'aos' ? 'AOS' : 'LOS');
});

const gmt = document.getElementById('clock-gmt');
const local = document.getElementById('clock-local');
setInterval(() => {
  const d = new Date();
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  const doy = String(Math.floor((d.getTime() - start) / 864e5)).padStart(3, '0');
  gmt.textContent = `${doy}/${d.toISOString().slice(11, 19)}`;
  local.textContent = d.toLocaleTimeString([], { hour12: false });
}, 250);

const params = new URLSearchParams(location.search);
telemetry.start({ forceSimulated: params.has('sim') });
route();
