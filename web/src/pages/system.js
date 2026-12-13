import { telemetry } from '../telemetry/stream.js';
import { TELEMETRY } from '../telemetry/ids.js';
import { itemsFor, prettyName } from '../telemetry/systems.js';
import { h, sparkline } from '../ui/widgets.js';

/**
 * Generic system page: every telemetry item for the system as a live card.
 * Each system gets a bespoke page later; this keeps every screen reachable now.
 */
export function mount({ page, system }) {
  page.classList.add('scroll');
  const names = itemsFor(system);
  page.append(
    h(`<div class="page-head"><h1>${system.name}</h1><p>${names.length} live telemetry items · bespoke ${system.short} layout coming next</p></div>`)
  );
  const grid = h(`<div class="cards"></div>`);
  page.append(grid);

  const cards = names.map((name) => {
    const el = h(`
      <div class="glass card">
        <div class="name">${prettyName(name)}</div>
        <div class="val">—</div>
        <canvas></canvas>
        <div class="id">${TELEMETRY[name]}</div>
      </div>`);
    grid.append(el);
    return { name, val: el.querySelector('.val'), spark: sparkline(el.querySelector('canvas')) };
  });

  const update = () => {
    for (const c of cards) {
      const raw = telemetry.raw(c.name);
      if (raw === undefined) continue;
      const n = Number(raw);
      c.val.textContent = Number.isFinite(n) ? (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : +n.toFixed(3)) : raw;
      c.spark.push(n);
    }
  };
  update();
  const timer = setInterval(update, 1000);
  return () => clearInterval(timer);
}
