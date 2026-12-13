import { createISSScene } from '../scene/issScene.js';
import { telemetry } from '../telemetry/stream.js';
import { h, fmt, dial, sparkline } from '../ui/widgets.js';
import { totalPowerKW } from './overview.js';

const CHANNELS = ['1a', '3a', '1b', '3b', '2a', '4a', '2b', '4b'];
const SEGMENT = { '1a': 'S4', '3a': 'S4', '1b': 'S6', '3b': 'S6', '2a': 'P4', '4a': 'P4', '2b': 'P6', '4b': 'P6' };

export function mount({ stage, page }) {
  const s = createISSScene();
  s.camera.position.set(0, 70, 150);
  stage.mount({ scene: s.scene, camera: s.camera, onFrame: s.onFrame, target: s.target, bloom: 0.5 });
  stage.controls.autoRotate = false;

  const left = h(`<div class="hud left" style="width:420px;bottom:20px;overflow-y:auto"><div class="eps-wings" style="grid-template-columns:1fr 1fr" id="eps-wings"></div></div>`);
  const right = h(`
    <div class="hud right">
      <div class="glass">
        <div class="panel-title">Array output <span class="tag">USOS</span></div>
        <div class="metric"><span class="v" id="eps-total">—</span><span class="u">kW</span></div>
        <canvas id="eps-spark" style="width:100%;height:44px;margin-top:8px"></canvas>
      </div>
      <div class="glass">
        <div class="panel-title">Solar alpha joints</div>
        <div class="dials" id="eps-dials"></div>
      </div>
    </div>`);
  page.append(left, right);

  const cards = {};
  for (const ch of CHANNELS) {
    const el = h(`
      <div class="glass wing-card">
        <h3>${ch.toUpperCase()} <small>${SEGMENT[ch]} · β <b class="beta">—</b></small></h3>
        <div class="kv"><span>VOLTAGE</span><span class="volt">—</span></div>
        <div class="bar"><i class="vbar" style="width:0"></i></div>
        <div class="kv"><span>CURRENT</span><span class="amp">—</span></div>
        <div class="kv"><span>POWER</span><span class="pow">—</span></div>
        <canvas style="width:100%;height:26px"></canvas>
      </div>`);
    cards[ch] = { el, spark: null };
    left.querySelector('#eps-wings').append(el);
  }
  for (const ch of CHANNELS) cards[ch].spark = sparkline(cards[ch].el.querySelector('canvas'), '#ffb547', 60);

  const dials = { psarj: dial('PORT'), ssarj: dial('STBD') };
  Object.values(dials).forEach((d) => right.querySelector('#eps-dials').append(d.el));
  const total = sparkline(right.querySelector('#eps-spark'), '#39d0ff', 120);

  const update = () => {
    for (const ch of CHANNELS) {
      const v = telemetry.get(`voltage_${ch}`);
      const a = telemetry.get(`current_${ch}`);
      const p = (v * -a) / 1000;
      const c = cards[ch].el;
      c.querySelector('.volt').textContent = `${fmt(v, 1)} V`;
      c.querySelector('.amp').textContent = `${fmt(a, 1)} A`;
      c.querySelector('.pow').textContent = `${fmt(p, 2)} kW`;
      c.querySelector('.beta').textContent = `${fmt(telemetry.get(`beta${ch}`), 0)}°`;
      c.querySelector('.vbar').style.width = `${Math.max(0, Math.min(100, ((v - 120) / 40) * 100))}%`;
      cards[ch].spark.push(p);
    }
    const kw = totalPowerKW();
    right.querySelector('#eps-total').textContent = fmt(kw, 1);
    total.push(kw);
    for (const [k, d] of Object.entries(dials)) d.set(telemetry.get(k));
  };
  update();
  const timer = setInterval(update, 1000);
  return () => clearInterval(timer);
}
