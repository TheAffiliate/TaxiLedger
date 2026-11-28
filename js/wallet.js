/* TaxiLedger Driver Portal — Wallet Connection & Fuji Chain Guard */

import { ASSOCIATION_CONFIG, FUJI_CHAIN, DEMO_DRIVERS } from './config.js';

const STORAGE_KEY = 'taxiledger_driver_session_v1';

const defaultState = {
  mode: 'disconnected', // 'demo' | 'injected' | 'disconnected'
  connectedAddress: null,
  selectedDemoCode: null,
  chainId: null,
  providerLabel: null,
};

let listenersAttached = false;

export function getEthereumProvider() {
  if (typeof window === 'undefined' || !window.ethereum) return null;
  const eth = window.ethereum;
  if (Array.isArray(eth.providers) && eth.providers.length > 0) {
    return (
      eth.providers.find((p) => p.isMetaMask) ||
      eth.providers.find((p) => p.isAvalanche || p.isCoreWallet) ||
      eth.providers[0]
    );
  }
  return eth;
}

export function getWalletState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...defaultState };
    }
    const parsed = JSON.parse(raw);
    return {
      ...defaultState,
      ...parsed,
    };
  } catch {
    return { ...defaultState };
  }
}

function saveWalletState(nextState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
  window.dispatchEvent(new CustomEvent('taxiledger:wallet-changed', { detail: nextState }));
}

export function isOnFujiNetwork(state = getWalletState()) {
  if (!state.connectedAddress) return true;
  if (state.mode === 'demo') return true;
  return Number(state.chainId) === FUJI_CHAIN.chainId;
}

export function hasInjectedWallet() {
  return Boolean(getEthereumProvider());
}

export function isAssociationAdminAddress(address) {
  if (!address) return false;
  return address.toLowerCase() === ASSOCIATION_CONFIG.adminAddress.toLowerCase();
}

export async function requestWalletAccounts(provider) {
  try {
    await provider.request({
      method: 'wallet_requestPermissions',
      params: [{ eth_accounts: {} }],
    });
  } catch (err) {
    if (err?.code === 4001) {
      throw new Error('Connection was rejected in the wallet.');
    }
    // Some wallets do not implement wallet_requestPermissions — fall back below.
  }
  return provider.request({ method: 'eth_requestAccounts' });
}

export function detectWalletLabel(provider = getEthereumProvider()) {
  if (!provider) return 'Browser Wallet';
  if (provider.isAvalanche || provider.isCoreWallet) return 'Core Wallet';
  if (provider.isMetaMask) return 'MetaMask';
  return 'Web3 Wallet';
}

export async function switchToFujiNetwork(provider = getEthereumProvider()) {
  if (!provider) {
    throw new Error('Browser wallet not available to switch networks.');
  }

  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: FUJI_CHAIN.chainIdHex }],
    });
  } catch (err) {
    if (err && err.code === 4902) {
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: FUJI_CHAIN.chainIdHex,
            chainName: FUJI_CHAIN.chainName,
            rpcUrls: [FUJI_CHAIN.rpcUrl],
            nativeCurrency: FUJI_CHAIN.nativeCurrency,
            blockExplorerUrls: [FUJI_CHAIN.explorerBaseUrl],
          },
        ],
      });
    } else {
      throw err;
    }
  }

  const chainHex = await provider.request({ method: 'eth_chainId' });
  const current = getWalletState();
  if (current.mode === 'injected') {
    saveWalletState({
      ...current,
      chainId: parseInt(chainHex, 16),
    });
  }
}

/**
 * @param {{ role?: 'driver' | 'admin' }} [options]
 */
export async function connectInjectedWallet(options = {}) {
  const role = options.role === 'admin' ? 'admin' : 'driver';
  const provider = getEthereumProvider();
  if (!provider) {
    throw new Error('No browser wallet detected. Install MetaMask or Core Wallet, or pick a Demo Driver Profile below.');
  }

  let accounts;
  try {
    accounts = await requestWalletAccounts(provider);
  } catch (err) {
    if (err?.code === 4001) {
      throw new Error('Connection was rejected in the wallet.');
    }
    throw new Error(err?.message || 'Could not connect to the browser wallet.');
  }

  if (!accounts || accounts.length === 0) {
    throw new Error('No wallet account was authorized.');
  }

  if (role === 'driver' && isAssociationAdminAddress(accounts[0])) {
    throw new Error(
      'MetaMask is on the association admin account. On this driver portal, open MetaMask, switch to your driver member account, then use Connect Browser Wallet again. Association admin tasks belong in the Association dashboard.'
    );
  }

  try {
    await switchToFujiNetwork(provider);
  } catch (err) {
    throw new Error(
      (err?.message || 'Could not switch to Avalanche Fuji.') +
        ' Approve adding/switching to Fuji C-Chain (43113) in your wallet.'
    );
  }

  const chainHex = await provider.request({ method: 'eth_chainId' });
  const chainId = parseInt(chainHex, 16);

  const nextState = {
    mode: 'injected',
    connectedAddress: accounts[0],
    selectedDemoCode: null,
    chainId,
    providerLabel: detectWalletLabel(provider),
  };

  attachInjectedListeners(provider);
  saveWalletState(nextState);
  return nextState;
}

export function selectDemoDriver(driverCode) {
  const driver = DEMO_DRIVERS.find((d) => d.code === driverCode) || DEMO_DRIVERS[0];
  const nextState = {
    mode: 'demo',
    connectedAddress: driver.wallet,
    selectedDemoCode: driver.code,
    chainId: FUJI_CHAIN.chainId,
    providerLabel: 'Demo Driver Wallet',
  };
  saveWalletState(nextState);
  return nextState;
}

export function disconnectWallet() {
  const nextState = {
    mode: 'disconnected',
    connectedAddress: null,
    selectedDemoCode: null,
    chainId: null,
    providerLabel: null,
  };
  saveWalletState(nextState);
  return nextState;
}

export function attachInjectedListeners(provider = getEthereumProvider()) {
  if (listenersAttached || !provider || typeof provider.on !== 'function') {
    return;
  }
  listenersAttached = true;

  provider.on('accountsChanged', (accounts) => {
    const current = getWalletState();
    if (current.mode !== 'injected') return;
    if (!accounts || accounts.length === 0) {
      disconnectWallet();
    } else {
      saveWalletState({
        ...current,
        connectedAddress: accounts[0],
      });
    }
  });

  provider.on('chainChanged', (chainHex) => {
    const current = getWalletState();
    if (current.mode !== 'injected') return;
    saveWalletState({
      ...current,
      chainId: typeof chainHex === 'string' ? parseInt(chainHex, 16) : Number(chainHex),
    });
  });
}

export async function hydrateInjectedSession() {
  const current = getWalletState();
  if (current.mode !== 'injected') return current;

  const provider = getEthereumProvider();
  if (!provider) {
    disconnectWallet();
    return getWalletState();
  }

  attachInjectedListeners(provider);
  try {
    const accounts = await provider.request({ method: 'eth_accounts' });
    const chainHex = await provider.request({ method: 'eth_chainId' });
    if (accounts && accounts.length > 0) {
      if (isAssociationAdminAddress(accounts[0])) {
        disconnectWallet();
        return getWalletState();
      }
      const updated = {
        ...current,
        connectedAddress: accounts[0],
        chainId: parseInt(chainHex, 16),
        providerLabel: detectWalletLabel(provider),
      };
      saveWalletState(updated);
      return updated;
    }
    disconnectWallet();
    return getWalletState();
  } catch {
    return current;
  }
}