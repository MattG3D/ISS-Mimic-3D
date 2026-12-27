import { telemetry } from './telemetry/stream.js';

const CHANNELS = ['1a', '1b', '2a', '2b', '3a', '3b', '4a', '4b'];
const t = (name) => telemetry.get(name);
const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');

export function totalPowerKW() {
  let sum = 0;
  for (const ch of CHANNELS) {
    const p = t(`voltage_${ch}`) * -t(`current_${ch}`);
    if (Number.isFinite(p) && p > 0) sum += p;
  }
  return sum / 1000;
}

const wingPower = (ch) => (t(`voltage_${ch}`) * -t(`current_${ch}`)) / 1000;

/** Row helpers: [label, () => value text, unit] */
const deg = (label, name, d = 1) => [label, () => num(t(name), d), '°'];
const val = (label, name, unit = '', d = 1) => [label, () => num(t(name), d), unit];
const onOff = (label, name) => [label, () => (t(name) === 1 ? 'ON' : t(name) === 0 ? 'OFF' : '—'), ''];

const wingLabel = (ch) => ({
  anchor: `wing_${ch}`,
  title: ch.toUpperCase(),
  rows: [['P', () => num(wingPower(ch), 1), 'kW'], deg('β', `beta${ch}`, 0)],
});

/**
 * Every page of the app is a "view" of the same station: a camera shot,
 * the labels pinned to hardware, and a headline. `system` links a view to
 * its telemetry group in telemetry/systems.js for the data drawer.
 */
export const VIEWS = {
  overview: {
    title: 'International Space Station',
    kicker: 'Live from orbit',
    shot: { pos: [118, 52, 118], target: [0, -3, 4] },
    autoRotate: true,
    headline: () => [
      ['Array power', num(totalPowerKW(), 1), 'kW'],
      ['Solar β', num(t('USGNC_PS_Solar_Beta_Angle'), 1), '°'],
      ['Mass', Number.isFinite(t('iss_mass')) ? Math.round(t('iss_mass')).toLocaleString() : '—', 'kg'],
    ],
    labels: [
      { anchor: 'sarj_P', title: 'Port SARJ', rows: [deg('α', 'psarj')] },
      { anchor: 'sarj_S', title: 'Starboard SARJ', rows: [deg('α', 'ssarj')] },
      { anchor: 'lab', title: 'Destiny', rows: [val('Cabin', 'LAB_PCA_Cabin_Pressure', 'mmHg'), val('ppO₂', 'LAB_MCA_ppO2', 'mmHg')] },
      { anchor: 'sgant', title: 'Ku-band', rows: [deg('El', 'sgant_elevation'), onOff('TX', 'kuband_transmit')] },
      { anchor: 'zvezda', title: 'Zvezda', rows: [val('Mode', 'russian_mode', '', 0)] },
    ],
  },
  eps: {
    system: 'eps',
    title: 'Electrical Power',
    kicker: 'Eight solar array wings',
    shot: { pos: [26, 34, 150], target: [0, 0, 0] },
    headline: () => [
      ['Array power', num(totalPowerKW(), 1), 'kW'],
      ['Port SARJ', num(t('psarj'), 1), '°'],
      ['Stbd SARJ', num(t('ssarj'), 1), '°'],
    ],
    labels: [...CHANNELS.map(wingLabel), { anchor: 'sarj_P', title: 'Port SARJ', rows: [deg('α', 'psarj')] }, { anchor: 'sarj_S', title: 'Stbd SARJ', rows: [deg('α', 'ssarj')] }],
  },
  tcs: {
    system: 'tcs',
    title: 'Thermal Control',
    kicker: 'Ammonia loops and radiators',
    shot: { pos: [44, 70, 70], target: [0, 0, 10] },
    headline: () => [
      ['Loop A', num(t('loopa_temp'), 1), '°C'],
      ['Loop B', num(t('loopb_temp'), 1), '°C'],
    ],
    labels: [
      { anchor: 'radiator_S', title: 'Stbd radiator · Loop A', rows: [deg('TRRJ', 'strrj'), val('Temp', 'loopa_temp', '°C'), val('Flow', 'loopa_flowrate', 'kg/h', 0), val('Press', 'loopa_pressure', 'kPa', 0)] },
      { anchor: 'radiator_P', title: 'Port radiator · Loop B', rows: [deg('TRRJ', 'ptrrj'), val('Temp', 'loopb_temp', '°C'), val('Flow', 'loopb_flowrate', 'kg/h', 0), val('Press', 'loopb_pressure', 'kPa', 0)] },
    ],
  },
  gnc: {
    system: 'gnc',
    title: 'Guidance, Navigation & Control',
    kicker: 'Attitude held by four gyroscopes',
    shot: { pos: [28, 20, 34], target: [0, -1, 3] },
    headline: () => [
      ['CMGs online', num(t('USGNC_CA_Num_CMGs_Online'), 0), ''],
      ['Momentum', num(t('USGNC_CA_CMG_Mom_Act_Cap_Pct'), 0), '%'],
      ['Solar β', num(t('USGNC_PS_Solar_Beta_Angle'), 1), '°'],
    ],
    labels: [
      {
        anchor: 'cmg',
        title: 'Control moment gyros',
        rows: [1, 2, 3, 4].map((n) => [`CMG${n}`, () => num(t(`USGNC_CMG${n}_Current_Wheel_Speed`), 0), 'rpm']),
      },
      { anchor: 'lab', title: 'GNC computers', rows: [val('US mode', 'us_gnc_mode', '', 0), val('ISS mode', 'iss_mode', '', 0), val('Att err X', 'USGNC_CA_Att_Error_X', '°', 2)] },
    ],
  },
  eclss: {
    system: 'eclss',
    title: 'Life Support',
    kicker: 'Air, water and pressure',
    shot: { pos: [38, -2, 30], target: [-1, -5, 1] },
    headline: () => [
      ['Cabin', num(t('LAB_PCA_Cabin_Pressure'), 0), 'mmHg'],
      ['ppO₂', num(t('LAB_MCA_ppO2'), 0), 'mmHg'],
      ['ppCO₂', num(t('LAB_MCA_ppCO2'), 1), 'mmHg'],
    ],
    labels: [
      { anchor: 'lab', title: 'Destiny air', rows: [val('Cabin', 'LAB_PCA_Cabin_Pressure', 'mmHg'), val('ppO₂', 'LAB_MCA_ppO2', 'mmHg'), val('ppCO₂', 'LAB_MCA_ppCO2', 'mmHg', 2)] },
      { anchor: 'node3', title: 'Tranquility', rows: [val('O₂ gen', 'Node_3_OGA_O2_Production_Rate', 'lb/d', 1), val('Water', 'Node_3_WPA_Water_Storage_Qty_Ctrl', '%', 0), val('Urine', 'Node_3_UPA_WSTA_Qty_Ctrl_Pct', '%', 0)] },
      { anchor: 'airlock', title: 'Quest', rows: [val('Cabin', 'Airlock_PCA_Cabin_Pressure', 'mmHg'), val('Crewlock', 'crewlock_pres', 'mmHg')] },
    ],
  },
  ct: {
    system: 'ct',
    title: 'Communication & Tracking',
    kicker: 'Ku-band video and S-band voice',
    shot: { pos: [18, 24, 24], target: [0, 3, 2] },
    headline: () => [
      ['Ku TX', t('kuband_transmit') === 1 ? 'ON' : 'OFF', ''],
      ['Active SASA', num(t('active_sasa'), 0), ''],
    ],
    labels: [
      { anchor: 'sgant', title: 'Ku-band dish', rows: [deg('El', 'sgant_elevation'), deg('XEl', 'sgant_xel'), onOff('TX', 'kuband_transmit')] },
      { anchor: 'sasa_S', title: 'SASA 1', rows: [deg('Az', 'sasa1_azimuth'), deg('El', 'sasa1_elevation')] },
      { anchor: 'sasa_P', title: 'SASA 2', rows: [deg('Az', 'sasa2_azimuth'), deg('El', 'sasa2_elevation')] },
    ],
  },
  cdh: {
    system: 'cdh',
    title: 'Command & Data Handling',
    kicker: 'The station’s computers',
    shot: { pos: [20, -8, -24], target: [0, -5, -1] },
    headline: () => [
      ['Commands', num(t('Prim_CCS_MDM_Std_Cmd_Accept_Cnt'), 0), ''],
      ['Laptops', num(t('Prim_CCS_MDM_PCS_Cnct_Cnt'), 0), ''],
    ],
    labels: [
      { anchor: 'lab', title: 'Primary C&C MDM', rows: [val('Std cmds', 'Prim_CCS_MDM_Std_Cmd_Accept_Cnt', '', 0), val('Data loads', 'Prim_CCS_MDM_Data_Load_Cmd_Accept_Cnt', '', 0), val('PCS links', 'Prim_CCS_MDM_PCS_Cnct_Cnt', '', 0)] },
    ],
  },
  robo: {
    system: 'robo',
    title: 'Robotics',
    kicker: 'Canadarm2 and the Mobile Transporter',
    shot: { pos: [34, 22, -46], target: [0, 0, -10] },
    headline: () => [
      ['MT position', num(t('MSS MT Position Float'), 0), ''],
      ['Elbow', num(t('SSRMS EP Measured Joint Position'), 1), '°'],
    ],
    labels: [
      {
        anchor: 'ssrms',
        title: 'Canadarm2 joints',
        rows: ['SR', 'SY', 'SP', 'EP', 'WP', 'WY', 'WR'].map((j) => deg(j, `SSRMS ${j} Measured Joint Position`)),
      },
      { anchor: 'mt', title: 'Mobile Transporter', rows: [val('Pos', 'MSS MT Position Float', '', 0), val('Port', 'MSS MT Utility Port ID', '', 0)] },
    ],
  },
  eva: {
    system: 'eva',
    title: 'Spacewalks & Airlock',
    kicker: 'Quest airlock and suit power',
    shot: { pos: [36, 4, 30], target: [7, -5, 6] },
    headline: () => [['Crewlock', num(t('crewlock_pres'), 0), 'mmHg']],
    labels: [
      { anchor: 'airlock', title: 'Quest crewlock', rows: [val('Press', 'crewlock_pres', 'mmHg'), val('EMU1', 'PSA_EMU1_VOLTS', 'V'), val('EMU2', 'PSA_EMU2_VOLTS', 'V'), val('UIA EV1', 'UIA_EV_1_VOLTS', 'V')] },
    ],
  },
  rs: {
    system: 'rs',
    title: 'Russian Segment',
    kicker: 'Zvezda, Zarya and docking ports',
    shot: { pos: [30, 10, 58], target: [0, -5, 24] },
    headline: () => [['Mode', num(t('russian_mode'), 0), '']],
    labels: [
      { anchor: 'zvezda', title: 'Zvezda', rows: [val('Mode', 'russian_mode', '', 0), onOff('Kurs 1', 'RSMCS_SM_KURS1_On'), val('Kurs rng', 'RSMCS_SM_KURS_Rng', 'm', 0), onOff('Dock', 'RSMCS_SM_Dock_Contact')] },
    ],
  },
};
