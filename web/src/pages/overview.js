import { createISSScene } from '../scene/issScene.js';
import { telemetry } from '../telemetry/stream.js';
import { SYSTEMS } from '../telemetry/systems.js';
import { h, fmt, dial } from '../ui/widgets.js';

const CHANNELS = ['1a', '1b', '2a', '2b', '3a', '3b', '4a', '4b'];

export function totalPowerKW() {
  let sum = 0;
  for (const ch of CHANNELS) {
    const p = telemetry.get(`voltage_${ch}`) * -telemetry.get(`current_${ch}`);
    if (Number.isFinite(p) && p > 0) sum += p;
  }
  return sum / 1000;
}

export function mount({ stage, page }) {
  const s = createISSScene();
  stage.mount({ scene: s.scene, camera: s.camera, onFrame: s.onFrame, target: s.target, bloom: 0.5 });

  const left = h(`
    <div class="hud left">
      <div class="glass">
        <div class="panel-title">Station <span class="tag" id="ov-mode">—</span></div>
        <div class="metric"><span class="l">Generated power</span><span class="v" id="ov-power">—</span><span class="u">kW</span></div>
        <div style="height:12px"></div>
        <div class="joint-grid">
          <div class="joint"><span>SOLAR β</span><span id="ov-beta">—</span></div>
          <div class="joint"><span>CMGs</span><span id="ov-cmg">—</span></div>
          <div class="joint"><span>MASS kg</span><span id="ov-mass">—</span></div>
          <div class="joint"><span>CABIN mmHg</span><span id="ov-press">—</span></div>
        </div>
      </div>
      <div class="glass">
        <div class="panel-title">Beta gimbals <span class="tag">BGA</span></div>
        <div class="joint-grid" id="ov-bgas"></div>
      </div>
    </div>`);

  const right = h(`
    <div class="hud right">
      <div class="glass">
        <div class="panel-title">Rotary joints <span class="tag">LIVE</span></div>
        <div class="dials" id="ov-dials"></div>
      </div>
    </div>`);

  const bottom = h(`<div class="hud bottom"><div class="launcher" id="ov-launch"></div></div>`);

  const dials = { psarj: dial('PORT SARJ'), ssarj: dial('STBD SARJ'), ptrrj: dial('PORT TRRJ'), strrj: dial('STBD TRRJ') };
  Object.values(dials).forEach((d) => right.querySelector('#ov-dials').append(d.el));

  const bgaEls = {};
  for (const ch of CHANNELS) {
    const el = h(`<div class="joint"><span>${ch.toUpperCase()}</span><span>—</span></div>`);
    bgaEls[ch] = el.lastElementChild;
    left.querySelector('#ov-bgas').append(el);
  }

  const launch = bottom.querySelector('#ov-launch');
  for (const sys of SYSTEMS) {
    launch.append(h(`<a class="glass launch" href="#/${sys.id}"><span class="short">${sys.short}</span><span class="name">${sys.name}</span></a>`));
  }

  page.append(left, right, bottom);

  const $ = (id) => page.querySelector(id);
  const update = () => {
    $('#ov-power').textContent = fmt(totalPowerKW(), 1);
    $('#ov-beta').textContent = fmt(telemetry.get('USGNC_PS_Solar_Beta_Angle'), 1) + '°';
    $('#ov-cmg').textContent = fmt(telemetry.get('USGNC_CA_Num_CMGs_Online'), 0);
    $('#ov-mass').textContent = Number.isFinite(telemetry.get('iss_mass')) ? Math.round(telemetry.get('iss_mass')).toLocaleString() : '—';
    $('#ov-press').textContent = fmt(telemetry.get('LAB_PCA_Cabin_Pressure'), 1);
    const mode = telemetry.raw('iss_mode');
    $('#ov-mode').textContent = mode ? `MODE ${mode}` : telemetry.status.toUpperCase();
    for (const [k, d] of Object.entries(dials)) d.set(telemetry.get(k));
    for (const ch of CHANNELS) bgaEls[ch].textContent = fmt(telemetry.get(`beta${ch}`), 1) + '°';
  };
  update();
  const timer = setInterval(update, 1000);
  return () => clearInterval(timer);
}
