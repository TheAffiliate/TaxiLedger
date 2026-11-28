/* Re-export shared Fuji + contract configuration (single source of truth) */
import { ASSOCIATION_CONFIG, FUJI_CHAIN } from '../../js/config.js';

export {
  FUJI_CHAIN,
  ASSOCIATION_CONFIG,
  CONTRIBUTION_TYPES as TYPES,
  CONTRIBUTION_STATUS,
  RECORD_KINDS,
  TAXI_LEDGER_ABI,
  DEMO_DRIVERS,
} from '../../js/config.js';

export const EXPLORER = FUJI_CHAIN.explorerBaseUrl;
export const ADMIN = ASSOCIATION_CONFIG.adminAddress;
export const NAME_HASH = ASSOCIATION_CONFIG.nameHash;

/** UI labels; contract uses uint8 reasonCode */
export const REASONS = [
  ['1', 'Wrong amount entered'],
  ['2', 'Logged against the wrong member'],
  ['3', 'Duplicate entry'],
  ['4', 'Other (explain in note)'],
];