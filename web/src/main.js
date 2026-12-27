import './ui/style.css';
import { Stage } from './scene/stage.js';
import { telemetry } from './telemetry/stream.js';
import { VIEWS } from './views.js';
import * as station from './pages/station.js';
import * as orbit from './pages/orbit.js';

const stageEl = document.getElementById('stage');
const pageEl = document.getElementById('page');
const dockEl = document.getElementById('dock');
const stage = new Stage(stageEl);
if (new URLSearchParams(location.search).has('debug')) window.mimic = { stage };

const DOCK = [
  ['', 'ISS'],
  ['orbit', 'Orbit'],
  ['eps', 'Power'],
  ['tcs', 'Thermal'],
  ['gnc', 'GNC'],
  ['eclss', 'Life support'],
  ['ct', 'Comms'],
  ['cdh', 'Computers'],
  ['robo', 'Robotics'],
  ['eva', 'EVA'],
  ['rs', 'Russian'],
];
for (const [id, label] of DOCK) {
  const a = document.createElement('a');
  a.className = 'dock-item';
  a.href = `#/${id}`;
  a.dataset.route = id;
  a.textContent = label;
  dockEl.append(a);
}

let cleanup = null;
function route() {
  const id = location.hash.replace(/^#\/?/, '');
  cleanup?.();
  pageEl.replaceChildren();
  const known = id === 'orbit' || VIEWS[id];
  const viewId = known ? id : 'overview';
  cleanup = (id === 'orbit' ? orbit : station).mount({ stage, page: pageEl, viewId }) ?? null;
  for (const a of dockEl.children) a.classList.toggle('active', a.dataset.route === (known ? id : ''));
}
window.addEventListener('hashchange', route);

// Top bar status
const pill = (el, cls, text) => {
  el.className = `pill ${cls}`;
  el.lastElementChild.textContent = text;
};
const feedPill = document.getElementById('feed-pill');
const signalPill = document.getElementById('signal-pill');
telemetry.addEventListener('status', (e) => {
  const s = e.detail;
  pill(feedPill, s === 'live' ? 'good' : s === 'simulated' ? 'warn' : '', s === 'live' ? 'Live' : s === 'simulated' ? 'Simulated' : 'Connecting');
});
telemetry.addEventListener('signal', (e) => pill(signalPill, e.detail === 'aos' ? 'good' : 'bad', e.detail === 'aos' ? 'AOS' : 'LOS'));

const gmt = document.getElementById('clock-gmt');
setInterval(() => {
  const d = new Date();
  const doy = String(Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5)).padStart(3, '0');
  gmt.textContent = `${doy} · ${d.toISOString().slice(11, 19)} GMT`;
}, 250);

telemetry.start({ forceSimulated: new URLSearchParams(location.search).has('sim') });
route();
