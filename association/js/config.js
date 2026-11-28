/* TaxiLedger Association Admin — configuration */
export const FUJI_CHAIN = { chainId: 43113, chainIdHex: '0xa869', chainName: 'Avalanche Fuji C-Chain', rpcUrl: 'https://api.avax-test.network/ext/bc/C/rpc', explorerBaseUrl: 'https://testnet.snowtrace.io' };
export const ASSOCIATION_CONFIG = {
  name: 'Gauteng Demo Taxi Association',
  nameHash: '0x9e3b8d47b19414cf8d58a5178c6244f798bc8d3f22b49428a3d551e4c9f8b210',
  // Set to the deployed TaxiLedger.sol address. Empty = demo ledger (see js/app.js "demo ledger").
  contractAddress: '',
  adminAddress: '0xA4F29018cB4E73D019A11245bD899e77120c9B34',
};
export const EXPLORER = FUJI_CHAIN.explorerBaseUrl;
export const ADMIN = ASSOCIATION_CONFIG.adminAddress;
export const NAME_HASH = ASSOCIATION_CONFIG.nameHash;
export const TYPES = ['Monthly', 'Membership', 'Maintenance', 'Other'];
export const REASONS = [['AMOUNT_ENTRY_ERROR', 'Wrong amount entered'], ['WRONG_MEMBER', 'Logged against the wrong member'], ['DUPLICATE_ENTRY', 'Duplicate entry'], ['OTHER', 'Other (explain in note)']];
