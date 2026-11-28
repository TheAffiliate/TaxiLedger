/* TaxiLedger Driver Portal — Shared Workspace Shell, Mode Strip, Wallet Modal & Chain Guard */

import { ASSOCIATION_CONFIG, DEMO_DRIVERS, FUJI_CHAIN } from './config.js';
import { escapeHtml, isLiveContractConfigured, shortenAddress } from './contract.js';
import {
  connectInjectedWallet,
  disconnectWallet,
  getWalletState,
  hasInjectedWallet,
  hydrateInjectedSession,
  isOnFujiNetwork,
  selectDemoDriver,
  switchToFujiNetwork,
} from './wallet.js';

export function statusIconSvg(status, kind) {
  if (status === 'Reversed' || kind === 'Reversal') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/></svg>`;
  }
  if (kind === 'Correction') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 12l2 2 4-4"/><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>`;
}

export function renderStatusHtml(status, kind) {
  if (kind === 'Reversal') {
    return `<span class="status-label status-reversed">${statusIconSvg(status, kind)}<span>Reversal</span></span>`;
  }
  if (status === 'Reversed') {
    return `<span class="status-label status-reversed">${statusIconSvg(status, kind)}<span>Reversed</span></span>`;
  }
  if (kind === 'Correction') {
    return `<span class="status-label status-correction">${statusIconSvg(status, kind)}<span>On record (Correction)</span></span>`;
  }
  return `<span class="status-label status-active">${statusIconSvg(status, kind)}<span>On record</span></span>`;
}

export function externalLinkSvg() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
}

export function renderLoadingSkeleton(withHero = false) {
  return `
    <div class="skeleton-stack" aria-busy="true" aria-label="Loading ledger records">
      ${withHero ? '<div class="skeleton-hero"></div>' : ''}
      <div class="surface-panel panel-body">
        <div class="skeleton-stack">
          <div class="skeleton-row"></div>
          <div class="skeleton-row"></div>
          <div class="skeleton-row"></div>
        </div>
      </div>
    </div>
  `;
}

export function renderErrorPanel(message, onRetry) {
  return `
    <div class="surface-panel" role="alert">
      <div class="empty-state">
        <h2 class="empty-state-title">Unable to load ledger data</h2>
        <p class="empty-state-text">${escapeHtml(message || 'An unexpected error occurred while reading the ledger.')}</p>
        ${onRetry ? `<button type="button" class="btn btn-primary" id="error-retry-btn">Try Again</button>` : ''}
      </div>
    </div>
  `;
}

function renderSidebarNav() {
  const activePage = document.body.dataset.page || 'dashboard';
  const assocEl = document.getElementById('sidebar-assoc-name');
  const netEl = document.getElementById('sidebar-assoc-meta');
  if (assocEl) assocEl.textContent = ASSOCIATION_CONFIG.name;
  if (netEl) netEl.textContent = ASSOCIATION_CONFIG.deployedNetwork;

  const links = document.querySelectorAll('.sidebar-nav .nav-link');
  links.forEach((link) => {
    const target = link.getAttribute('data-nav');
    if (target === activePage) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    } else {
      link.classList.remove('is-active');
      link.removeAttribute('aria-current');
    }
  });
}

function setupMobileDrawer() {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const openBtn = document.getElementById('menu-toggle-btn');
  const closeBtn = document.getElementById('sidebar-close-btn');

  if (!sidebar || !backdrop || !openBtn) return;

  const openDrawer = () => {
    sidebar.classList.add('is-open');
    backdrop.classList.add('is-open');
    openBtn.setAttribute('aria-expanded', 'true');
  };

  const closeDrawer = () => {
    sidebar.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    openBtn.setAttribute('aria-expanded', 'false');
  };

  openBtn.addEventListener('click', openDrawer);
  if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      closeWalletModal();
    }
  });
}

function updateModeStrip() {
  const strip = document.getElementById('mode-strip');
  if (!strip) return;
  const state = getWalletState();

  if (isLiveContractConfigured() && state.mode === 'injected') {
    strip.classList.add('is-live');
    strip.textContent = `AVALANCHE FUJI TESTNET · live contract ${shortenAddress(ASSOCIATION_CONFIG.contractAddress)}`;
  } else if (isLiveContractConfigured()) {
    strip.classList.add('is-live');
    strip.textContent = `FUJI CONTRACT READY · connect wallet for on-chain reads · ${shortenAddress(ASSOCIATION_CONFIG.contractAddress)}`;
  } else {
    strip.classList.remove('is-live');
    strip.textContent = 'DEMO MODE · sample data, nothing is on a blockchain';
  }
}

function updateTopbarWalletButton() {
  const btn = document.getElementById('wallet-connect-btn');
  if (!btn) return;
  const state = getWalletState();

  if (!state.connectedAddress || state.mode === 'disconnected') {
    btn.textContent = 'Connect Wallet';
    btn.classList.add('btn-gold');
    return;
  }

  btn.classList.add('btn-gold');
  if (state.mode === 'demo' && state.selectedDemoCode) {
    btn.textContent = `${state.selectedDemoCode} · ${shortenAddress(state.connectedAddress)}`;
  } else {
    btn.textContent = shortenAddress(state.connectedAddress);
  }
}

function updateChainGuardBanner() {
  const banner = document.getElementById('chain-guard-banner');
  if (!banner) return;

  const state = getWalletState();
  if (!state.connectedAddress || isOnFujiNetwork(state)) {
    banner.hidden = true;
    return;
  }

  const chainLabel = document.getElementById('chain-guard-current');
  if (chainLabel) {
    chainLabel.textContent = `Connected chain ID ${state.chainId}. Switch to ${FUJI_CHAIN.chainName} (${FUJI_CHAIN.chainId}) to verify live records.`;
  }
  banner.hidden = false;
}

function ensureWalletModal() {
  if (document.getElementById('wallet-modal-backdrop')) return;

  const modal = document.createElement('div');
  modal.id = 'wallet-modal-backdrop';
  modal.className = 'modal-backdrop';
  modal.hidden = true;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'wallet-modal-title');

  const driverButtonsHtml = DEMO_DRIVERS.map((driver) => {
    const statusText = driver.active ? 'Active' : 'Deactivated';
    return `
      <button type="button" class="wallet-option-btn" data-demo-driver="${escapeHtml(driver.code)}">
        <span>
          <span class="wallet-option-title">${escapeHtml(driver.code)} · ${escapeHtml(driver.routeLabel)}</span>
          <span class="wallet-option-desc mono">${escapeHtml(shortenAddress(driver.wallet))} · ${statusText}</span>
        </span>
        <span class="text-link">Select</span>
      </button>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="wallet-modal-title" class="modal-title">Driver Wallet Connection</h2>
        <button type="button" class="btn btn-secondary" id="wallet-modal-close" aria-label="Close wallet dialog" style="min-height: 36px; padding: 6px 12px;">Close</button>
      </div>
      <div class="modal-body">
        <div id="wallet-modal-error" class="alert-banner alert-banner-error" hidden></div>

        <div>
          <div class="detail-label" style="margin-bottom: 8px;">Avalanche Fuji Wallet (MetaMask / Core)</div>
          <button type="button" class="wallet-option-btn" id="connect-injected-btn" ${hasInjectedWallet() ? '' : 'disabled'}>
            <span>
              <span class="wallet-option-title">${hasInjectedWallet() ? 'Connect Browser Wallet' : 'Browser Wallet Not Detected'}</span>
              <span class="wallet-option-desc">Opens your wallet to pick or approve an account on Fuji (43113). Do not use the association admin account here.</span>
            </span>
            <span class="text-link">Connect</span>
          </button>
        </div>

        <div>
          <div class="detail-label" style="margin-bottom: 8px;">Demo Driver Profiles (Sample Data)</div>
          <div class="wallet-option-list">
            ${driverButtonsHtml}
          </div>
        </div>

        <div id="wallet-disconnect-row" style="padding-top: 8px; border-top: 1px solid var(--border-hairline); display: flex; justify-content: space-between; align-items: center; gap: 12px;">
          <span class="panel-subtitle" id="wallet-modal-status">Not connected</span>
          <button type="button" class="btn btn-secondary" id="wallet-disconnect-btn">Disconnect</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeWalletModal();
  });

  document.getElementById('wallet-modal-close').addEventListener('click', closeWalletModal);

  document.getElementById('connect-injected-btn').addEventListener('click', async () => {
    const btn = document.getElementById('connect-injected-btn');
    const errEl = document.getElementById('wallet-modal-error');
    errEl.hidden = true;
    if (!hasInjectedWallet()) {
      errEl.textContent = 'Install MetaMask or Core Wallet, then reload this page.';
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    const prevLabel = btn.querySelector('.wallet-option-title')?.textContent;
    try {
      await connectInjectedWallet();
      closeWalletModal();
    } catch (err) {
      errEl.textContent = err?.message || 'Unable to connect browser wallet.';
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      if (prevLabel && btn.querySelector('.wallet-option-title')) {
        btn.querySelector('.wallet-option-title').textContent = prevLabel;
      }
    }
  });

  modal.querySelectorAll('[data-demo-driver]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-demo-driver');
      selectDemoDriver(code);
      closeWalletModal();
    });
  });

  document.getElementById('wallet-disconnect-btn').addEventListener('click', () => {
    disconnectWallet();
    closeWalletModal();
  });
}

export function openWalletModal() {
  ensureWalletModal();
  const modal = document.getElementById('wallet-modal-backdrop');
  const statusEl = document.getElementById('wallet-modal-status');
  const disconnectBtn = document.getElementById('wallet-disconnect-btn');
  const errEl = document.getElementById('wallet-modal-error');
  const connectInjected = document.getElementById('connect-injected-btn');
  const state = getWalletState();

  errEl.hidden = true;

  if (connectInjected) {
    connectInjected.disabled = !hasInjectedWallet();
    const title = connectInjected.querySelector('.wallet-option-title');
    if (title) {
      title.textContent = hasInjectedWallet() ? 'Connect Browser Wallet' : 'Browser Wallet Not Detected';
    }
  }

  if (state.connectedAddress) {
    statusEl.textContent = `${state.providerLabel || 'Wallet'}: ${shortenAddress(state.connectedAddress)}`;
    disconnectBtn.hidden = false;
  } else {
    statusEl.textContent = 'No wallet connected';
    disconnectBtn.hidden = true;
  }

  modal.hidden = false;
}

export function closeWalletModal() {
  const modal = document.getElementById('wallet-modal-backdrop');
  if (modal) modal.hidden = true;
}

export async function initShell() {
  renderSidebarNav();
  setupMobileDrawer();
  ensureWalletModal();

  await hydrateInjectedSession();
  updateTopbarWalletButton();
  updateModeStrip();
  updateChainGuardBanner();

  const connectBtn = document.getElementById('wallet-connect-btn');
  if (connectBtn) {
    connectBtn.addEventListener('click', openWalletModal);
  }

  const switchBtn = document.getElementById('switch-fuji-btn');
  if (switchBtn) {
    switchBtn.addEventListener('click', async () => {
      switchBtn.disabled = true;
      try {
        await switchToFujiNetwork();
      } catch (err) {
        console.error(err);
      } finally {
        switchBtn.disabled = false;
      }
    });
  }

  window.addEventListener('taxiledger:wallet-changed', () => {
    updateTopbarWalletButton();
    updateModeStrip();
    updateChainGuardBanner();
  });
}
