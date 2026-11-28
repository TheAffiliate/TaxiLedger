/* Driver — submit association contribution (AVAX payment + record request for admin) */

import { BrowserProvider, formatEther, parseEther } from 'ethers';
import { ASSOCIATION_CONFIG, CONTRIBUTION_TYPES } from './config.js';
import {
  escapeHtml,
  fetchDriverProfile,
  formatZarFromCents,
  getSnowtraceTxUrl,
  isLiveContractConfigured,
  shortenAddress,
} from './contract.js';
import { zarStringToCents, noteToHash } from './encoding.js';
import { initShell, renderErrorPanel, renderLoadingSkeleton } from './app.js';
import {
  getEthereumProvider,
  getWalletState,
  hasInjectedWallet,
  isOnFujiNetwork,
  switchToFujiNetwork,
} from './wallet.js';
import { addPendingRequest, setRecordDraft } from './pending-requests.js';
import { explainWriteError } from './tx-errors.js';

const DEMO_AVTX_PER_ZAR = 0.00001; // illustrative Fuji demo rate only

function parseAvaxInput(value) {
  const cleaned = String(value || '').trim();
  if (!cleaned) return null;
  try {
    return parseEther(cleaned);
  } catch {
    return null;
  }
}

function suggestAvaxFromZar(cents) {
  const zar = cents / 100;
  const avax = zar * DEMO_AVTX_PER_ZAR;
  if (avax <= 0) return '0.01';
  return avax < 0.0001 ? avax.toFixed(6) : avax.toFixed(4);
}

async function sendAvaxToAssociation(signer, valueWei) {
  const from = await signer.getAddress();
  const balance = await signer.provider.getBalance(from);
  const gasPrice = (await signer.provider.getFeeData()).gasPrice ?? 25_000_000_000n;
  const gasReserve = 21_000n * gasPrice * 2n;

  if (balance < valueWei) {
    throw new Error(
      `Not enough AVAX on Fuji (balance ~${formatEther(balance)} AVAX, payment ${formatEther(valueWei)} AVAX). Get test AVAX from https://faucet.avax.network/ or leave the AVAX field empty to only queue the request.`
    );
  }
  if (balance < valueWei + gasReserve) {
    throw new Error(
      'Not enough AVAX to cover this payment plus gas. Lower the AVAX amount, fund your wallet from https://faucet.avax.network/, or leave AVAX empty to queue without an on-chain payment.'
    );
  }

  try {
    const tx = await signer.sendTransaction({
      to: ASSOCIATION_CONFIG.adminAddress,
      value: valueWei,
    });
    const receipt = await tx.wait();
    return receipt.hash;
  } catch (err) {
    throw new Error(explainWriteError(err));
  }
}

async function renderPage() {
  const root = document.getElementById('make-contribution-root');
  if (!root) return;

  root.innerHTML = renderLoadingSkeleton();
  const profile = await fetchDriverProfile();
  const live = isLiveContractConfigured();
  const wallet = getWalletState();

  if (!profile.connected) {
    root.innerHTML = renderErrorPanel(
      'Connect your driver wallet or choose a demo profile before submitting a contribution.',
      () => renderPage()
    );
    document.getElementById('error-retry-btn')?.addEventListener('click', () => renderPage());
    return;
  }

  if (!profile.driver) {
    root.innerHTML = renderErrorPanel(
      live && wallet.mode === 'injected'
        ? 'This wallet is not registered to a driver code. Ask your association administrator to call registerMember for your wallet.'
        : 'Select a demo driver profile that is registered with the association.',
      () => renderPage()
    );
    document.getElementById('error-retry-btn')?.addEventListener('click', () => renderPage());
    return;
  }

  if (!profile.driver.active) {
    root.innerHTML = renderErrorPanel('Your driver account is deactivated. Contact the association administrator.', () =>
      renderPage()
    );
    document.getElementById('error-retry-btn')?.addEventListener('click', () => renderPage());
    return;
  }

  const typeOptions = CONTRIBUTION_TYPES.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');

  root.innerHTML = `
    <div class="alert-banner alert-banner-warning">
      <div class="alert-banner-content">
        <span>
          Cash and EFT still happen off-chain. You can send an optional <strong>AVAX</strong> payment to the association treasurer on Fuji
          and queue a <strong>ZAR</strong> record request. The official ledger row is created when an admin calls
          <code class="mono">recordContribution</code>.
        </span>
      </div>
    </div>

    <section class="surface-panel panel-body">
      <form id="make-contribution-form" class="admin-form" novalidate>
        <p class="panel-subtitle">Driver <span class="mono">${escapeHtml(profile.driver.code)}</span> · wallet ${escapeHtml(shortenAddress(profile.driver.wallet || wallet.connectedAddress))}</p>

        <label class="field-block">
          <span class="field-label">Contribution type</span>
          <select name="type" class="input" required>${typeOptions}</select>
        </label>

        <label class="field-block">
          <span class="field-label">Amount (ZAR)</span>
          <input name="amountZar" class="input" inputmode="decimal" placeholder="350.00" required autocomplete="off" />
          <span class="field-hint">Stored on the ledger as whole cents after the admin records it.</span>
        </label>

        <label class="field-block">
          <span class="field-label">Note for treasurer</span>
          <textarea name="note" class="input" maxlength="200" rows="3" placeholder="e.g. December rank levy paid in cash at Bree Street rank"></textarea>
        </label>

        <label class="field-block">
          <span class="field-label">AVAX payment (Fuji testnet, optional)</span>
          <input name="avaxAmount" class="input mono" inputmode="decimal" placeholder="0.01" />
          <span class="field-hint">Sent to association admin ${escapeHtml(shortenAddress(ASSOCIATION_CONFIG.adminAddress))}. Leave blank to skip on-chain payment.</span>
        </label>

        <div class="form-actions" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:20px">
          <button type="submit" class="btn btn-gold">Submit contribution</button>
          <a class="btn btn-secondary" href="./index.html">Back to dashboard</a>
        </div>
      </form>
      <p id="mc-feedback" class="panel-subtitle" role="status" hidden></p>
    </section>
  `;

  const form = document.getElementById('make-contribution-form');
  const feedback = document.getElementById('mc-feedback');
  const amountInput = form.querySelector('[name="amountZar"]');
  const avaxInput = form.querySelector('[name="avaxAmount"]');

  amountInput?.addEventListener('input', () => {
    try {
      const cents = Number(zarStringToCents(amountInput.value));
      if (cents > 0 && avaxInput && !avaxInput.dataset.userEdited) {
        avaxInput.value = suggestAvaxFromZar(cents);
      }
    } catch {
      /* ignore */
    }
  });
  avaxInput?.addEventListener('input', () => {
    avaxInput.dataset.userEdited = '1';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.hidden = true;
    feedback.className = 'panel-subtitle';

    const fd = new FormData(form);
    let cents;
    try {
      cents = Number(zarStringToCents(fd.get('amountZar')));
    } catch (err) {
      feedback.hidden = false;
      feedback.textContent = err.message || 'Enter a valid ZAR amount.';
      feedback.className = 'panel-subtitle text-danger';
      return;
    }

    const type = String(fd.get('type'));
    const note = String(fd.get('note') || `${type} contribution from ${profile.driver.code}`).trim();
    const avaxRaw = String(fd.get('avaxAmount') || '').trim();

    let paymentTx = '';

    if (live && wallet.mode === 'injected' && avaxRaw) {
      if (!hasInjectedWallet()) {
        feedback.textContent = 'Install a browser wallet to send AVAX on Fuji.';
        feedback.hidden = false;
        return;
      }
      if (!isOnFujiNetwork()) {
        try {
          await switchToFujiNetwork();
        } catch (err) {
          feedback.textContent = err.message || 'Switch to Avalanche Fuji (43113) first.';
          feedback.hidden = false;
          return;
        }
      }
      const valueWei = parseAvaxInput(avaxRaw);
      if (!valueWei || valueWei <= 0n) {
        feedback.textContent = 'Enter a valid AVAX amount or leave the field empty.';
        feedback.hidden = false;
        return;
      }
      try {
        const provider = new BrowserProvider(getEthereumProvider());
        const signer = await provider.getSigner();
        paymentTx = await sendAvaxToAssociation(signer, valueWei);
      } catch (err) {
        feedback.hidden = false;
        feedback.className = 'panel-subtitle text-danger';
        feedback.textContent = explainWriteError(err) || err?.message || 'AVAX transfer was not completed.';
        return;
      }
    } else if (!live || wallet.mode === 'demo') {
      if (avaxRaw) paymentTx = `0xdemo${Date.now().toString(16)}`;
    }

    const request = addPendingRequest({
      memberCode: profile.driver.code,
      amountCents: cents,
      type,
      note,
      noteHash: noteToHash(note),
      paymentTx,
      avaxAmount: avaxRaw,
    });

    setRecordDraft({
      code: profile.driver.code,
      amountZar: fd.get('amountZar'),
      type,
      note,
      requestId: request.id,
    });

    feedback.hidden = false;
    feedback.className = 'panel-subtitle';
    feedback.innerHTML = `
      Contribution request <strong>${escapeHtml(request.id)}</strong> queued for the treasurer
      (${escapeHtml(formatZarFromCents(cents))} ${escapeHtml(type)}).
      ${
        paymentTx
          ? `AVAX payment tx: <a class="text-link" href="${escapeHtml(getSnowtraceTxUrl(paymentTx))}" target="_blank" rel="noopener noreferrer">${escapeHtml(paymentTx.slice(0, 14))}…</a>`
          : 'No AVAX payment was sent.'
      }
      The association admin can open <a class="text-link" href="../association/html/index.html#record">Record contribution</a> to publish the ledger entry.
    `;

    form.reset();
    if (avaxInput) delete avaxInput.dataset.userEdited;
  });
}

initShell();
renderPage();
window.addEventListener('taxiledger:wallet-changed', () => renderPage());