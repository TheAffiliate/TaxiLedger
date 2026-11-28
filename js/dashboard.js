/* TaxiLedger Driver Portal — 01. Driver Dashboard */

import { ASSOCIATION_CONFIG } from './config.js';
import {
  computeDriverStats,
  escapeHtml,
  fetchContributionById,
  fetchDriverContributions,
  formatShortDate,
  formatZarFromCents,
  getSnowtraceTxUrl,
  shortenAddress,
} from './contract.js';
import {
  externalLinkSvg,
  initShell,
  openWalletModal,
  renderErrorPanel,
  renderLoadingSkeleton,
  renderStatusHtml,
} from './app.js';

function renderEmptyDashboard(title, message, showConnectCta = true) {
  const root = document.getElementById('dashboard-root');
  if (!root) return;

  root.innerHTML = `
    <div class="surface-panel">
      <div class="empty-state">
        <h2 class="empty-state-title">${escapeHtml(title)}</h2>
        <p class="empty-state-text">${escapeHtml(message)}</p>
        ${
          showConnectCta
            ? `<button type="button" class="btn btn-gold" id="dashboard-connect-cta">Connect Driver Wallet</button>`
            : `<a href="./transparency.html" class="btn btn-secondary">View Public Ledger</a>`
        }
      </div>
    </div>
  `;

  const cta = document.getElementById('dashboard-connect-cta');
  if (cta) cta.addEventListener('click', openWalletModal);
}

async function renderDashboard() {
  const root = document.getElementById('dashboard-root');
  if (!root) return;

  root.innerHTML = renderLoadingSkeleton(true);

  try {
    const { profile, contributions } = await fetchDriverContributions();

    if (!profile.connected) {
      renderEmptyDashboard(
        'Connect your driver wallet',
        'Connect MetaMask, Core Wallet, or choose a Demo Driver Profile to view your recorded contributions and audit history.'
      );
      return;
    }

    if (!profile.driver) {
      renderEmptyDashboard(
        'Wallet not linked to a driver record',
        `No member reference was found for ${shortenAddress(profile.wallet || '')} in ${ASSOCIATION_CONFIG.name}. Switch to a Demo Driver Profile or verify your registered wallet with the association administrator.`,
        true
      );
      return;
    }

    const stats = computeDriverStats(contributions);
    const recent = contributions.slice(0, 5);

    const recentRowsHtml = recent.length
      ? recent
          .map((row) => {
            const isStruck = row.status === 'Reversed' || row.kind === 'Reversal';
            const amountClass = isStruck ? 'mono amount-struck' : 'mono';
            const explorerHref = getSnowtraceTxUrl(row.txHash);
            return `
              <tr>
                <td data-label="ID" class="mono">#${escapeHtml(row.id)}</td>
                <td data-label="Date">${escapeHtml(formatShortDate(row.recordedAt))}</td>
                <td data-label="Type">${escapeHtml(row.contribType)}</td>
                <td data-label="Entry">${escapeHtml(row.kind)}</td>
                <td data-label="Amount" class="align-right ${amountClass}">${escapeHtml(formatZarFromCents(row.amountCents))}</td>
                <td data-label="Status">${renderStatusHtml(row.status, row.kind)}</td>
                <td data-label="Verify" class="align-right">
                  <a href="./contribution-details.html?id=${encodeURIComponent(row.id)}" class="text-link">Details</a>
                  <span aria-hidden="true" style="color: var(--border-strong); margin: 0 6px;">·</span>
                  <a href="${escapeHtml(explorerHref)}" target="_blank" rel="noopener noreferrer" class="text-link">Fuji ${externalLinkSvg()}</a>
                </td>
              </tr>
            `;
          })
          .join('')
      : `
          <tr>
            <td colspan="7">
              <div class="empty-state">
                <p class="empty-state-title">No contributions recorded yet</p>
                <p class="empty-state-text">Entries submitted by your association administrator will appear here once confirmed on Avalanche Fuji.</p>
              </div>
            </td>
          </tr>
        `;

    const categories = ['Monthly', 'Membership', 'Maintenance', 'Other'];
    const categoryHtml = categories
      .map((cat) => {
        const item = stats.byCategory[cat];
        return `
          <div class="category-row">
            <div>
              <div class="category-name">${escapeHtml(cat)}</div>
              <div class="category-count">${escapeHtml(item.count)} active ${item.count === 1 ? 'entry' : 'entries'}</div>
            </div>
            <div class="category-amount">${escapeHtml(formatZarFromCents(item.cents))}</div>
          </div>
        `;
      })
      .join('');

    root.innerHTML = `
      <section class="hero-ledger-card" aria-label="Driver ledger summary">
        <div class="hero-ledger-top">
          <div>
            <div class="hero-ledger-label">Active recorded contributions (reversals excluded)</div>
            <div class="hero-ledger-amount">${escapeHtml(formatZarFromCents(stats.activeTotalCents))}</div>
          </div>
          <div class="hero-ledger-driver-meta">
            <span class="hero-driver-code">Driver ${escapeHtml(profile.driver.code)}</span>
            <span class="hero-driver-sub">${escapeHtml(profile.driver.routeLabel)} · <span class="mono">${escapeHtml(shortenAddress(profile.driver.wallet))}</span></span>
          </div>
        </div>

        <div class="hero-subtiles">
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.activeCount)}</span>
            <span class="hero-subtile-label">active contributions</span>
          </div>
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.reversedCount)}</span>
            <span class="hero-subtile-label">reversed contributions</span>
          </div>
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.totalRecordedCount)}</span>
            <span class="hero-subtile-label">total ledger entries</span>
          </div>
        </div>
      </section>

      <section class="kpi-grid" aria-label="Detailed driver metrics">
        <article class="kpi-card">
          <span class="kpi-label">Total Recorded Gross</span>
          <span class="kpi-value">${escapeHtml(formatZarFromCents(stats.totalRecordedCents))}</span>
          <span class="kpi-sub">${escapeHtml(stats.totalRecordedCount)} total entries logged</span>
        </article>

        <article class="kpi-card">
          <span class="kpi-label">Active Standing</span>
          <span class="kpi-value">${escapeHtml(formatZarFromCents(stats.activeTotalCents))}</span>
          <span class="kpi-sub">${escapeHtml(stats.activeCount)} on-record contributions</span>
        </article>

        <article class="kpi-card">
          <span class="kpi-label">Reversed Entries</span>
          <span class="kpi-value">${escapeHtml(formatZarFromCents(stats.reversedTotalCents))}</span>
          <span class="kpi-sub">${escapeHtml(stats.reversedCount)} superseded in audit chain</span>
        </article>

        <article class="kpi-card">
          <span class="kpi-label">Driver Acknowledged</span>
          <span class="kpi-value">${escapeHtml(stats.acknowledgedCount)} / ${escapeHtml(stats.activeCount)}</span>
          <span class="kpi-sub">Active records confirmed seen</span>
        </article>
      </section>

      <section class="lookup-section" aria-labelledby="dash-lookup-heading">
        <h2 id="dash-lookup-heading" class="section-heading-display">Look Up a Record</h2>
        <form id="dash-lookup-form" class="lookup-form" novalidate>
          <input
            type="number"
            min="1"
            step="1"
            id="dash-lookup-input"
            class="lookup-input"
            placeholder="Record number (1–16)"
            aria-label="Record number"
          />
          <button type="submit" class="lookup-btn">Find</button>
        </form>
        <div id="dash-lookup-error" class="alert-banner alert-banner-error" role="alert" hidden></div>
      </section>

      <div class="dashboard-split">
        <section class="surface-panel" aria-labelledby="recent-activity-heading">
          <div class="panel-header">
            <div>
              <h2 id="recent-activity-heading" class="panel-title">Recent Entries</h2>
              <p class="panel-subtitle">Latest on-chain records logged for ${escapeHtml(profile.driver.code)}</p>
            </div>
            <a href="./contributions.html" class="text-link">View full history</a>
          </div>
          <div class="table-wrap">
            <table class="ledger-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Entry</th>
                  <th class="align-right">Amount</th>
                  <th>Status</th>
                  <th class="align-right">Verify</th>
                </tr>
              </thead>
              <tbody>
                ${recentRowsHtml}
              </tbody>
            </table>
          </div>
        </section>

        <aside class="surface-panel" aria-labelledby="category-totals-heading">
          <div class="panel-header">
            <div>
              <h2 id="category-totals-heading" class="panel-title">Active by Type</h2>
              <p class="panel-subtitle">Excludes reversed rows</p>
            </div>
          </div>
          <div class="panel-body">
            <div class="category-breakdown-list">
              ${categoryHtml}
            </div>
          </div>
        </aside>
      </div>
    `;

    const lookupForm = document.getElementById('dash-lookup-form');
    const lookupInput = document.getElementById('dash-lookup-input');
    const lookupError = document.getElementById('dash-lookup-error');

    if (lookupForm) {
      lookupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        lookupError.hidden = true;
        const val = String(lookupInput.value || '').trim();
        const num = Number(val);

        if (!val || !Number.isInteger(num) || num <= 0) {
          lookupError.textContent = 'Enter a valid positive record number (for example: 1 to 16).';
          lookupError.hidden = false;
          return;
        }

        const result = await fetchContributionById(num);
        if (!result.record) {
          lookupError.textContent = `Record #${num} was not found in the ledger. Try a record number between 1 and 16.`;
          lookupError.hidden = false;
          return;
        }

        window.location.href = `./contribution-details.html?id=${encodeURIComponent(num)}`;
      });
    }
  } catch (err) {
    root.innerHTML = renderErrorPanel(err?.message, true);
    const retryBtn = document.getElementById('error-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', renderDashboard);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  await renderDashboard();
  window.addEventListener('taxiledger:wallet-changed', renderDashboard);
});
