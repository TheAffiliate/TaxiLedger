/* TaxiLedger Driver Portal — Wallet Connection & Fuji Chain Guard */

import { FUJI_CHAIN, DEMO_DRIVERS } from './config.js';

const STORAGE_KEY = 'taxiledger_driver_session_v1';

const defaultState = {
  mode: 'demo', // 'demo' | 'injected'
  connectedAddress: DEMO_DRIVERS[0].wallet,
  selectedDemoCode: DEMO_DRIVERS[0].code,
  chainId: FUJI_CHAIN.chainId,
  providerLabel: 'Demo Driver Wallet',
};

let listenersAttached = false;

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
  return typeof window !== 'undefined' && typeof window.ethereum !== 'undefined';
}

export function detectWalletLabel() {
  if (!hasInjectedWallet()) return 'Browser Wallet';
  if (window.ethereum.isAvalanche || window.ethereum.isCoreWallet) return 'Core Wallet';
  if (window.ethereum.isMetaMask) return 'MetaMask';
  return 'Web3 Wallet';
}

export async function connectInjectedWallet() {
  if (!hasInjectedWallet()) {
    throw new Error('No browser wallet detected. Install MetaMask or Core Wallet, or use a Demo Driver Wallet below.');
  }

  const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts || accounts.length === 0) {
    throw new Error('No wallet account was authorized.');
  }

  const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
  const chainId = parseInt(chainHex, 16);

  const nextState = {
    mode: 'injected',
    connectedAddress: accounts[0],
    selectedDemoCode: null,
    chainId,
    providerLabel: detectWalletLabel(),
  };

  attachInjectedListeners();
  saveWalletState(nextState);
  return nextState;
}

export async function switchToFujiNetwork() {
  if (!hasInjectedWallet()) {
    throw new Error('Browser wallet not available to switch networks.');
  }

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: FUJI_CHAIN.chainIdHex }],
    });
  } catch (err) {
    // 4902 = Chain not yet added to wallet
    if (err && err.code === 4902) {
      await window.ethereum.request({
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

  const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
  const current = getWalletState();
  saveWalletState({
    ...current,
    chainId: parseInt(chainHex, 16),
  });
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
    mode: 'demo',
    connectedAddress: null,
    selectedDemoCode: null,
    chainId: null,
    providerLabel: null,
  };
  saveWalletState(nextState);
  return nextState;
}

export function attachInjectedListeners() {
  if (listenersAttached || !hasInjectedWallet() || typeof window.ethereum.on !== 'function') {
    return;
  }
  listenersAttached = true;

  window.ethereum.on('accountsChanged', (accounts) => {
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

  window.ethereum.on('chainChanged', (chainHex) => {
    const current = getWalletState();
    if (current.mode !== 'injected') return;
    saveWalletState({
      ...current,
      chainId: parseInt(chainHex, 16),
    });
  });
}

// Re-sync live wallet address if an injected session was previously active
export async function hydrateInjectedSession() {
  const current = getWalletState();
  if (current.mode !== 'injected' || !hasInjectedWallet()) return current;

  attachInjectedListeners();
  try {
    const accounts = await window.ethereum.request({ method: 'eth_accounts' });
    const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
    if (accounts && accounts.length > 0) {
      const updated = {
        ...current,
        connectedAddress: accounts[0],
        chainId: parseInt(chainHex, 16),
      };
      saveWalletState(updated);
      return updated;
    }
  } catch {
    // Keep existing state if silent check fails
  }
  return current;
}
