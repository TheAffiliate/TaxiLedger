/* TaxiLedger — Admin console (Fuji): register members, record, reverse, correct */

import { BrowserProvider, Contract } from 'ethers';
import { ASSOCIATION_CONFIG, TAXI_LEDGER_ABI } from './config.js';
import { isLiveContractConfigured, getReadOnlyContract, loadRecentAssociationContributions } from './chain-read.js';
import { memberRefFromCode, noteToHash, zarStringToCents } from './encoding.js';
import {
  escapeHtml,
  formatDateTime,
  formatZarFromCents,
  getSnowtraceTxUrl,
  shortenAddress,
} from './contract.js';
import { initShell, renderErrorPanel } from './app.js';
import {
  connectInjectedWallet,
  getEthereumProvider,
  getWalletState,
  hasInjectedWallet,
  isOnFujiNetwork,
  switchToFujiNetwork,
} from './wallet.js';

function el(id) {
  return document.getElementById(id);
}

async function getSignerContract() {
  if (!hasInjectedWallet()) throw new Error('Connect MetaMask or Core Wallet.');
  if (!isOnFujiNetwork()) {
    await switchToFujiNetwork();
  }
  const provider = new BrowserProvider(getEthereumProvider());
  const signer = await provider.getSigner();
  return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, signer);
}

function showStatus(message, ok = true) {
  const box = el('admin-status');
  if (!box) return;
  box.className = ok ? 'admin-status admin-status-ok' : 'admin-status admin-status-err';
  box.textContent = message;
}

async function refreshAdminView() {
  const root = el('admin-root');
  if (!root || !isLiveContractConfigured()) {
    root.innerHTML = renderErrorPanel('Contract address is not configured.');
    return;
  }

  const wallet = getWalletState();
  if (!wallet.connectedAddress) {
    root.innerHTML = `
      <div class="surface-panel panel-body">
        <p>Connect the <strong>association admin wallet</strong> (${shortenAddress(ASSOCIATION_CONFIG.adminAddress)}) to register drivers and record contributions on Fuji.</p>
        <button type="button" class="btn btn-gold" id="admin-connect-btn">Connect Admin Wallet</button>
      </div>`;
    el('admin-connect-btn')?.addEventListener('click', async () => {
      await connectInjectedWallet({ role: 'admin' });
      await refreshAdminView();
    });
    return;
  }

  const contract = getReadOnlyContract();
  let isAdmin = false;
  try {
    isAdmin = await contract.isAdmin(wallet.connectedAddress);
  } catch {
    isAdmin = wallet.connectedAddress.toLowerCase() === ASSOCIATION_CONFIG.adminAddress.toLowerCase();
  }

  const { items } = await loadRecentAssociationContributions(contract, 15);

  const rows =
    items.length > 0
      ? items
          .map(
            (r) => `
        <tr>
          <td class="mono">#${r.id}</td>
          <td>${escapeHtml(r.memberCode)}</td>
          <td>${escapeHtml(r.kind)}</td>
          <td class="align-right mono">${escapeHtml(formatZarFromCents(r.amountCents))}</td>
          <td>${escapeHtml(formatDateTime(r.recordedAt))}</td>
          <td><a class="text-link" href="./contribution-details.html?id=${r.id}">Details</a></td>
        </tr>`
          )
          .join('')
      : '<tr><td colspan="6">No contributions recorded yet.</td></tr>';

  root.innerHTML = `
    <div class="surface-panel panel-body admin-grid">
      <p class="mono">Contract ${shortenAddress(ASSOCIATION_CONFIG.contractAddress)} · Admin ${isAdmin ? '✓' : '✗ not admin'}</p>

      <section>
        <h2 class="section-title">Register member</h2>
        <form id="register-form" class="admin-form">
          <label>Driver code <input name="code" placeholder="JHB-001" required class="input" /></label>
          <label>Member wallet <input name="wallet" placeholder="0x…" required class="input mono" /></label>
          <button type="submit" class="btn btn-primary" ${isAdmin ? '' : 'disabled'}>Register on Fuji</button>
        </form>
      </section>

      <section>
        <h2 class="section-title">Record contribution</h2>
        <form id="record-form" class="admin-form">
          <label>Driver code <input name="code" placeholder="JHB-001" required class="input" /></label>
          <label>Amount (ZAR) <input name="amount" placeholder="350.00" required class="input" /></label>
          <label>Type
            <select name="type" class="input">
              <option value="0">Monthly</option>
              <option value="1">Membership</option>
              <option value="2">Maintenance</option>
              <option value="3">Other</option>
            </select>
          </label>
          <label>Note (off-chain hash stored) <input name="note" placeholder="November levy" class="input" /></label>
          <button type="submit" class="btn btn-gold" ${isAdmin ? '' : 'disabled'}>Record on Fuji</button>
        </form>
      </section>

      <section>
        <h2 class="section-title">Reverse contribution</h2>
        <form id="reverse-form" class="admin-form">
          <label>Contribution ID <input name="id" type="number" min="1" required class="input" /></label>
          <label>Reason code (number) <input name="reason" type="number" value="1" class="input" /></label>
          <label>Note <input name="note" class="input" /></label>
          <button type="submit" class="btn btn-secondary" ${isAdmin ? '' : 'disabled'}>Reverse</button>
        </form>
      </section>

      <section>
        <h2 class="section-title">Record correction</h2>
        <form id="correct-form" class="admin-form">
          <label>Driver code <input name="code" required class="input" /></label>
          <label>Reversed original ID <input name="reversesId" type="number" min="1" required class="input" /></label>
          <label>Correct amount (ZAR) <input name="amount" required class="input" /></label>
          <label>Type
            <select name="type" class="input">
              <option value="0">Monthly</option>
              <option value="1">Membership</option>
              <option value="2">Maintenance</option>
              <option value="3">Other</option>
            </select>
          </label>
          <label>Note <input name="note" class="input" /></label>
          <button type="submit" class="btn btn-primary" ${isAdmin ? '' : 'disabled'}>Add correction</button>
        </form>
      </section>

      <section>
        <h2 class="section-title">Recent on-chain records</h2>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>ID</th><th>Driver</th><th>Kind</th><th>Amount</th><th>Recorded</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    </div>
    <div id="admin-status" class="admin-status" aria-live="polite"></div>
  `;

  if (isAdmin) {
    el('register-form')?.addEventListener('submit', onRegister);
    el('record-form')?.addEventListener('submit', onRecord);
    el('reverse-form')?.addEventListener('submit', onReverse);
    el('correct-form')?.addEventListener('submit', onCorrect);
  }
}

async function onRegister(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const contract = await getSignerContract();
    const ref = memberRefFromCode(fd.get('code'));
    const tx = await contract.registerMember(ref, String(fd.get('wallet')).trim());
    const receipt = await tx.wait();
    showStatus(`Member registered. Tx ${receipt.hash}`, true);
    await refreshAdminView();
  } catch (err) {
    showStatus(err.shortMessage || err.message, false);
  }
}

async function onRecord(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const contract = await getSignerContract();
    const ref = memberRefFromCode(fd.get('code'));
    const cents = zarStringToCents(fd.get('amount'));
    const noteHash = noteToHash(fd.get('note'));
    const tx = await contract.recordContribution(ref, cents, Number(fd.get('type')), noteHash);
    const receipt = await tx.wait();
    showStatus(`Contribution recorded. ${getSnowtraceTxUrl(receipt.hash)}`, true);
    await refreshAdminView();
  } catch (err) {
    showStatus(err.shortMessage || err.message, false);
  }
}

async function onReverse(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const contract = await getSignerContract();
    const noteHash = noteToHash(fd.get('note'));
    const tx = await contract.reverseContribution(Number(fd.get('id')), Number(fd.get('reason')), noteHash);
    const receipt = await tx.wait();
    showStatus(`Reversed. Tx ${receipt.hash}`, true);
    await refreshAdminView();
  } catch (err) {
    showStatus(err.shortMessage || err.message, false);
  }
}

async function onCorrect(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const contract = await getSignerContract();
    const ref = memberRefFromCode(fd.get('code'));
    const cents = zarStringToCents(fd.get('amount'));
    const noteHash = noteToHash(fd.get('note'));
    const tx = await contract.recordCorrection(ref, cents, Number(fd.get('type')), noteHash, Number(fd.get('reversesId')));
    const receipt = await tx.wait();
    showStatus(`Correction recorded. Tx ${receipt.hash}`, true);
    await refreshAdminView();
  } catch (err) {
    showStatus(err.shortMessage || err.message, false);
  }
}

async function boot() {
  try {
    await initShell();
  } catch {
    // admin page uses a minimal layout without full shell
  }
  await refreshAdminView();
  window.addEventListener('taxiledger:wallet-changed', () => refreshAdminView());
}

boot();