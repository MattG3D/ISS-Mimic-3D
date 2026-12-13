import { TELEMETRY } from './ids.js';

/**
 * Systems shown in the nav, mirroring the Kivy app's screen groups.
 * `match` picks which telemetry names belong on the system's page.
 */
export const SYSTEMS = [
  { id: 'eps', name: 'Electrical Power', short: 'EPS', icon: '⚡', match: /^(voltage_|current_|beta|DCSU_|psarj|ssarj|SARJ_)/ },
  { id: 'gnc', name: 'Guidance, Navigation & Control', short: 'GNC', icon: '◎', match: /^(USGNC_|iss_mode|iss_mass|us_gnc_mode|position_|velocity_|russian_mode)/ },
  { id: 'eclss', name: 'Life Support', short: 'ECLSS', icon: '☁', match: /(MCA_pp|CCAA|PCA_Cabin|UPA|WPA|OGA|VRS|VES|crewlock_pres|_Supply_)/ },
  { id: 'tcs', name: 'Thermal Control', short: 'TCS', icon: '❄', match: /^(loopa_|loopb_|ptrrj|strrj|.*TWMV|.*PPA_Avg)/ },
  { id: 'ct', name: 'Communication & Tracking', short: 'C&T', icon: '📡', match: /^(sgant_|sasa|active_sasa|kuband|Ku_|Audio_|VDS_|UHF_|RPCM_.*UHF)/ },
  { id: 'cdh', name: 'Command & Data Handling', short: 'C&DH', icon: '▦', match: /^(RPCM_.*MDM|Prim_CCS|Coarse_Time|Fine_Time)/ },
  { id: 'robo', name: 'Robotics', short: 'MSS', icon: '🦾', match: /^(MSS|SSRMS)/ },
  { id: 'eva', name: 'Spacewalks & Airlock', short: 'EVA', icon: '👩‍🚀', match: /^(PSA_|UIA_|Airlock_|RPCM_AL1A4A|crewlock)/ },
  { id: 'rs', name: 'Russian Segment', short: 'RS', icon: '☭', match: /^(RS|SM_|russian_mode)/ },
];

export function itemsFor(system) {
  return Object.keys(TELEMETRY).filter((name) => system.match.test(name));
}

/** "USGNC_CMG1_SpinBrg_Temp1" -> "CMG1 Spin Brg Temp1" */
export function prettyName(name) {
  return name
    .replace(/^(USGNC_|RSMCS_|RSProp_|MSS OCS |MSS )/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}
