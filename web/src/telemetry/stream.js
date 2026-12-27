import { LightstreamerClient, Subscription } from 'lightstreamer-client-web';
import { TELEMETRY, ITEMS } from './ids.js';

/**
 * Telemetry store fed by NASA's public ISSLIVE Lightstreamer feed.
 * Falls back to a simulated feed if the live feed can't be reached,
 * so every page always has something to draw.
 */
class TelemetryStore extends EventTarget {
  constructor() {
    super();
    this.values = new Map(); // item id -> { value, timestamp }
    this.status = 'connecting'; // connecting | live | simulated
    this.signal = 'unknown'; // aos | los | stale | unknown
    this.lastUpdate = 0;
    this._simTimer = null;
  }

  /** Read a value by friendly name (e.g. "psarj") or raw item id. */
  get(name, fallback = NaN) {
    const id = TELEMETRY[name] ?? name;
    const entry = this.values.get(id);
    if (!entry) return fallback;
    const n = Number(entry.value);
    return Number.isFinite(n) ? n : entry.value;
  }

  raw(name) {
    return this.values.get(TELEMETRY[name] ?? name)?.value;
  }

  _set(id, value, timestamp = Date.now()) {
    this.values.set(id, { value, timestamp });
    this.lastUpdate = performance.now();
    this.dispatchEvent(new CustomEvent('update', { detail: { id, value } }));
  }

  _setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.dispatchEvent(new CustomEvent('status', { detail: status }));
  }

  start({ forceSimulated = false } = {}) {
    if (forceSimulated) return this._startSimulation();
    this._connectLive();
    // If nothing arrives in a few seconds, keep the UI alive with simulated data.
    setTimeout(() => {
      if (this.status !== 'live') this._startSimulation();
    }, 6000);
  }

  _connectLive() {
    try {
      const client = new LightstreamerClient('https://push.lightstreamer.com', 'ISSLIVE');
      client.connectionOptions.setSlowingEnabled(false);

      const main = new Subscription('MERGE', ITEMS, ['Value', 'TimeStamp']);
      main.setRequestedSnapshot('yes');
      main.addListener({
        onItemUpdate: (u) => {
          this._stopSimulation();
          this._setStatus('live');
          this._set(u.getItemName(), u.getValue('Value'), Number(u.getValue('TimeStamp')));
        },
      });

      const time = new Subscription('MERGE', 'TIME_000001', ['Value', 'TimeStamp', 'Status.Class']);
      time.addListener({
        onItemUpdate: (u) => {
          // Same rule as Pi/iss_telemetry.py: Status.Class 24 means signal acquired.
          this.signal = u.getValue('Status.Class') === '24' ? 'aos' : 'los';
          this.dispatchEvent(new CustomEvent('signal', { detail: this.signal }));
        },
      });

      client.addListener({
        onStatusChange: (s) => {
          if (s.startsWith('DISCONNECTED') && this.status === 'live') this._startSimulation();
        },
      });
      client.connect();
      client.subscribe(main);
      client.subscribe(time);
      this._client = client;
    } catch (err) {
      console.warn('Live telemetry unavailable, using simulation', err);
      this._startSimulation();
    }
  }

  _stopSimulation() {
    clearInterval(this._simTimer);
    this._simTimer = null;
  }

  _startSimulation() {
    if (this._simTimer) return;
    this._setStatus('simulated');
    this.signal = 'aos';
    this.dispatchEvent(new CustomEvent('signal', { detail: this.signal }));
    const t0 = Date.now();
    const tick = () => {
      const t = (Date.now() - t0) / 1000;
      const orbit = (t / 92.68 / 60) * 360; // degrees through a ~92.7 minute orbit
      const wrap = (d) => ((d % 360) + 360) % 360;
      const set = (name, v) => this._set(TELEMETRY[name] ?? name, String(v));
      // SARJs track the sun once per orbit; BGAs hold near the beta angle with a slow wobble.
      set('psarj', wrap(orbit * 60).toFixed(2));
      set('ssarj', wrap(orbit * 60 + 180).toFixed(2));
      set('ptrrj', (25 * Math.sin(t / 40)).toFixed(2));
      set('strrj', (-25 * Math.sin(t / 40)).toFixed(2));
      const betas = ['beta1a', 'beta1b', 'beta2a', 'beta2b', 'beta3a', 'beta3b', 'beta4a', 'beta4b'];
      betas.forEach((b, i) => set(b, wrap(180 + 40 * Math.sin(t / 30 + i * 0.4)).toFixed(2)));
      const sunlit = Math.sin((orbit * Math.PI) / 180) > -0.3;
      ['1a', '1b', '2a', '2b', '3a', '3b', '4a', '4b'].forEach((ch, i) => {
        set(`voltage_${ch}`, (sunlit ? 151 + 2 * Math.sin(t + i) : 128 + Math.sin(t + i)).toFixed(1));
        set(`current_${ch}`, (sunlit ? -55 - 10 * Math.sin(t / 5 + i) : 12 + 3 * Math.sin(t / 7 + i)).toFixed(1));
      });
      set('USGNC_PS_Solar_Beta_Angle', (22 + 3 * Math.sin(t / 600)).toFixed(2));
      set('iss_mass', '450123');
      set('USGNC_CA_Num_CMGs_Online', '4');
      set('LAB_PCA_Cabin_Pressure', (757 + Math.sin(t / 20)).toFixed(1));
      set('LAB_MCA_ppO2', (160 + 2 * Math.sin(t / 50)).toFixed(1));
      set('LAB_MCA_ppCO2', (2.4 + 0.2 * Math.sin(t / 45)).toFixed(2));
      set('loopa_temp', (3.6 + 0.3 * Math.sin(t / 60)).toFixed(2));
      set('loopb_temp', (3.9 + 0.3 * Math.cos(t / 60)).toFixed(2));
      set('loopa_flowrate', (4100 + 50 * Math.sin(t / 10)).toFixed(0));
      set('loopb_flowrate', (4050 + 50 * Math.cos(t / 10)).toFixed(0));
      // Canadarm2 in a relaxed parked pose that slowly flexes; MT parked mid-truss.
      const pose = { SR: 0, SY: -20, SP: 30, EP: -110, WP: 60, WY: 0, WR: 0 };
      for (const [j, v] of Object.entries(pose)) set(`SSRMS ${j} Measured Joint Position`, (v + 8 * Math.sin(t / 25 + v)).toFixed(2));
      set('MSS MT Position Float', '0');
      set('sgant_elevation', (60 + 25 * Math.sin(t / 50)).toFixed(1));
      set('sgant_xel', (20 * Math.sin(t / 35)).toFixed(1));
      set('kuband_transmit', '1');
      ['USGNC_CMG1_Current_Wheel_Speed', 'USGNC_CMG2_Current_Wheel_Speed', 'USGNC_CMG3_Current_Wheel_Speed', 'USGNC_CMG4_Current_Wheel_Speed'].forEach((n) =>
        set(n, (6600 + 4 * Math.sin(t)).toFixed(0))
      );
      set('russian_mode', '6');
      // Attitude: hold LVLH with a small drift.
      const a = 0.01 * Math.sin(t / 100);
      set('USGNC_PS_Pointing_LVLH_Att_Quatrn_0', Math.cos(a).toFixed(6));
      set('USGNC_PS_Pointing_LVLH_Att_Quatrn_1', '0');
      set('USGNC_PS_Pointing_LVLH_Att_Quatrn_2', Math.sin(a).toFixed(6));
      set('USGNC_PS_Pointing_LVLH_Att_Quatrn_3', '0');
    };
    const walk = new Map();
    const fillRest = () => {
      for (const id of ITEMS) {
        if (this.values.has(id) && !walk.has(id)) continue;
        const prev = walk.get(id) ?? Math.random() * 100;
        const next = prev + (Math.random() - 0.5) * 0.8;
        walk.set(id, next);
        this._set(id, next.toFixed(2));
      }
    };
    const step = () => { tick(); fillRest(); };
    step();
    this._simTimer = setInterval(step, 1000);
  }
}

export const telemetry = new TelemetryStore();
