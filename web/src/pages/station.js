import * as THREE from 'three';
import { createWorld } from '../scene/world.js';
import { VIEWS } from '../views.js';
import { SYSTEMS, itemsFor, prettyName } from '../telemetry/systems.js';
import { TELEMETRY } from '../telemetry/ids.js';
import { telemetry } from '../telemetry/stream.js';
import { h, sparkline } from '../ui/widgets.js';

let world = null; // created once, reused by every station view

/** A station view: fly to the view's shot, pin its labels, show its headline. */
export function mount({ stage, page, viewId }) {
  world ??= createWorld();
  const view = VIEWS[viewId] ?? VIEWS.overview;
  const shot = view.shot;
  const firstMount = stage.scene !== world.scene;

  stage.mount({ scene: world.scene, camera: world.camera, onFrame: world.onFrame, target: new THREE.Vector3(...shot.target) });
  stage.controls.autoRotate = !!view.autoRotate;
  stage.controls.minDistance = 8;
  stage.controls.maxDistance = 400;
  stage.flyTo(new THREE.Vector3(...shot.pos), new THREE.Vector3(...shot.target), firstMount ? 4 : 2.4);
  world.setLabels(view.labels);

  const head = h(`
    <section class="headline">
      <div class="kicker">${view.kicker}</div>
      <h1>${view.title}</h1>
      <div class="headline-stats"></div>
    </section>`);
  page.append(head);
  const stats = head.querySelector('.headline-stats');

  const system = SYSTEMS.find((s) => s.id === view.system);
  let drawer = null;
  if (system) {
    const toggle = h(`<button class="drawer-toggle glass">All ${system.short} data <span>${itemsFor(system).length}</span></button>`);
    drawer = buildDrawer(system);
    toggle.addEventListener('click', () => drawer.el.classList.toggle('open'));
    drawer.el.querySelector('.drawer-close').addEventListener('click', () => drawer.el.classList.remove('open'));
    page.append(toggle, drawer.el);
  }

  const update = () => {
    stats.replaceChildren(
      ...view.headline().map(([l, v, u]) => h(`<div class="stat"><span class="l">${l}</span><span class="v">${v}<small>${u}</small></span></div>`))
    );
    world.refreshLabels();
    drawer?.update();
  };
  update();
  const timer = setInterval(update, 1000);
  return () => {
    clearInterval(timer);
    world.setLabels([]);
  };
}

function buildDrawer(system) {
  const names = itemsFor(system);
  const el = h(`
    <aside class="drawer glass">
      <header><div><div class="kicker">${system.short}</div><h2>${system.name}</h2></div><button class="drawer-close" aria-label="Close">✕</button></header>
      <div class="drawer-list"></div>
    </aside>`);
  const list = el.querySelector('.drawer-list');
  const rows = names.map((name) => {
    const row = h(`
      <div class="drow">
        <div class="drow-name">${prettyName(name)}<small>${TELEMETRY[name]}</small></div>
        <canvas></canvas>
        <div class="drow-val">—</div>
      </div>`);
    list.append(row);
    return { name, val: row.querySelector('.drow-val'), spark: sparkline(row.querySelector('canvas'), '#39d0ff', 40) };
  });
  return {
    el,
    update() {
      if (!el.classList.contains('open')) return;
      for (const r of rows) {
        const raw = telemetry.raw(r.name);
        if (raw === undefined) continue;
        const n = Number(raw);
        r.val.textContent = Number.isFinite(n) ? (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : +n.toFixed(3)) : raw;
        r.spark.push(n);
      }
    },
  };
}
