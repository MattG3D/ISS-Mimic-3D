export const h = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

export const fmt = (v, digits = 1) => (Number.isFinite(v) ? v.toFixed(digits) : '—');

/** Circular angle dial (0–360) as inline SVG, returns { el, set(deg) }. */
export function dial(label) {
  const el = h(`
    <div class="dial-wrap">
      <svg class="dial" viewBox="0 0 100 100">
        <defs>
          <radialGradient id="dg" cx="50%" cy="50%" r="50%">
            <stop offset="60%" stop-color="rgba(57,208,255,0)"/>
            <stop offset="100%" stop-color="rgba(57,208,255,0.12)"/>
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="44" fill="url(#dg)" stroke="rgba(120,170,230,0.25)" stroke-width="1"/>
        ${Array.from({ length: 36 }, (_, i) => {
          const a = (i * 10 * Math.PI) / 180;
          const r1 = i % 9 === 0 ? 36 : 40;
          return `<line x1="${50 + r1 * Math.sin(a)}" y1="${50 - r1 * Math.cos(a)}" x2="${50 + 44 * Math.sin(a)}" y2="${50 - 44 * Math.cos(a)}" stroke="rgba(160,190,230,${i % 9 === 0 ? 0.6 : 0.25})" stroke-width="${i % 9 === 0 ? 1.2 : 0.6}"/>`;
        }).join('')}
        <circle cx="50" cy="50" r="31" fill="none" stroke="rgba(57,208,255,0.08)" stroke-width="5"/>
        <path class="arc" fill="none" stroke="#39d0ff" stroke-width="5" stroke-linecap="round" d="" style="filter:drop-shadow(0 0 3px #39d0ff)"/>
        <g class="needle" style="transform-origin:50px 50px;transition:transform 900ms cubic-bezier(.2,.8,.2,1)">
          <path d="M50 3 L53.5 10 L46.5 10 Z" fill="#ffb547"/>
        </g>
        <text x="50" y="54" text-anchor="middle" font-family="JetBrains Mono" font-size="12" font-weight="600" fill="#e6eef8" class="readout">—</text>
      </svg>
      <div>${label}</div>
    </div>`);
  const needle = el.querySelector('.needle');
  const readout = el.querySelector('.readout');
  const arc = el.querySelector('.arc');
  let last = 0;
  return {
    el,
    set(deg) {
      if (!Number.isFinite(deg)) return;
      // Take the short way round so 359 -> 1 doesn't spin backwards.
      const delta = ((((deg - last) % 360) + 540) % 360) - 180;
      last += delta;
      needle.style.transform = `rotate(${last}deg)`;
      readout.textContent = `${deg.toFixed(1)}°`;
      const d = ((deg % 360) + 360) % 360;
      const a = (d * Math.PI) / 180;
      const x = 50 + 31 * Math.sin(a);
      const y = 50 - 31 * Math.cos(a);
      arc.setAttribute('d', d < 0.5 ? '' : `M50 19 A31 31 0 ${d > 180 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    },
  };
}

/** Tiny rolling line chart on a canvas. */
export function sparkline(canvas, color = '#39d0ff', size = 60) {
  const data = [];
  const ctx = canvas.getContext('2d');
  const draw = () => {
    const w = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const hgt = (canvas.height = canvas.clientHeight * devicePixelRatio);
    ctx.clearRect(0, 0, w, hgt);
    if (data.length < 2) return;
    let min = Math.min(...data);
    let max = Math.max(...data);
    if (max - min < 1e-6) { min -= 1; max += 1; }
    const x = (i) => (i / (size - 1)) * w;
    const y = (v) => hgt - ((v - min) / (max - min)) * (hgt - 4) - 2;
    const off = size - data.length;
    const grad = ctx.createLinearGradient(0, 0, 0, hgt);
    grad.addColorStop(0, color + '55');
    grad.addColorStop(1, color + '00');
    ctx.beginPath();
    data.forEach((v, i) => (i ? ctx.lineTo(x(i + off), y(v)) : ctx.moveTo(x(i + off), y(v))));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * devicePixelRatio;
    ctx.stroke();
    ctx.lineTo(x(size - 1), hgt);
    ctx.lineTo(x(off), hgt);
    ctx.fillStyle = grad;
    ctx.fill();
  };
  return {
    push(v) {
      if (!Number.isFinite(v)) return;
      data.push(v);
      if (data.length > size) data.shift();
      draw();
    },
  };
}
