/* TaxiLedger Driver Portal — Contribution History, Transaction Details, Driver Profile & Public Ledger */

import { ASSOCIATION_CONFIG, FUJI_CHAIN } from './config.js';
import {
  acknowledgeContributionRecord,
  escapeHtml,
  fetchAssociationTransparency,
  fetchContributionById,
  fetchDriverContributions,
  fetchDriverProfile,
  formatDateTime,
  formatShortDate,
  formatZarFromCents,
  getSnowtraceAddressUrl,
  getSnowtraceTxUrl,
  shortenAddress,
  shortenHash,
} from './contract.js';
import {
  externalLinkSvg,
  initShell,
  openWalletModal,
  renderErrorPanel,
  renderLoadingSkeleton,
  renderStatusHtml,
} from './app.js';

const historyFilterState = {
  type: 'All',
  status: 'All',
  query: '',
};

/* ============================================================================
   02. CONTRIBUTION HISTORY (contributions.html)
============================================================================ */

function exportCsv(rows, driverCode) {
  const headers = ['ID', 'DriverCode', 'Date', 'Type', 'Kind', 'AmountZAR', 'Status', 'RelatedID', 'Note', 'TxHash'];
  const csvRows = [headers.join(',')];

  for (const r of rows) {
    const line = [
      r.id,
      driverCode,
      new Date(r.recordedAt * 1000).toISOString(),
      r.contribType,
      r.kind,
      (r.amountCents / 100).toFixed(2),
      r.status,
      r.relatedId || 0,
      `"${String(r.note || '').replace(/"/g, '""')}"`,
      r.txHash || '',
    ];
    csvRows.push(line.join(','));
  }

  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `taxiledger-${driverCode.toLowerCase()}-contributions.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function renderContributionsPage(showLoader = true) {
  const root = document.getElementById('contributions-root');
  if (!root) return;

  if (showLoader) root.innerHTML = renderLoadingSkeleton(false);

  try {
    const { profile, contributions } = await fetchDriverContributions();

    if (!profile.connected || !profile.driver) {
      root.innerHTML = `
        <div class="surface-panel">
          <div class="empty-state">
            <h2 class="empty-state-title">Connect a driver wallet to inspect history</h2>
            <p class="empty-state-text">Select a Demo Driver Profile or connect your Avalanche Fuji wallet to filter monthly, membership, and maintenance records.</p>
            <button type="button" class="btn btn-gold" id="history-connect-btn">Connect Driver Wallet</button>
          </div>
        </div>
      `;
      document.getElementById('history-connect-btn').addEventListener('click', openWalletModal);
      return;
    }

    const types = ['All', 'Monthly', 'Membership', 'Maintenance', 'Other'];
    const segmentedButtonsHtml = types
      .map(
        (type) => `
        <button type="button" class="segmented-btn ${historyFilterState.type === type ? 'is-active' : ''}" data-type-filter="${escapeHtml(type)}">
          ${escapeHtml(type)}
        </button>
      `
      )
      .join('');

    const filtered = contributions.filter((item) => {
      if (historyFilterState.type !== 'All' && item.contribType !== historyFilterState.type) return false;
      if (historyFilterState.status !== 'All' && item.status !== historyFilterState.status) return false;
      if (historyFilterState.query.trim()) {
        const q = historyFilterState.query.trim().toLowerCase();
        const hay = `${item.id} ${item.contribType} ${item.kind} ${item.note} ${item.txHash}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const filteredActiveCents = filtered
      .filter((r) => r.status === 'Active' && r.kind !== 'Reversal')
      .reduce((sum, r) => sum + r.amountCents, 0);

    const rowsHtml = filtered.length
      ? filtered
          .map((row) => {
            const isStruck = row.status === 'Reversed' || row.kind === 'Reversal';
            const linkedLabel = row.relatedId ? `Linked #${row.relatedId}` : 'Primary entry';
            return `
              <tr>
                <td data-label="ID" class="mono">#${escapeHtml(row.id)}</td>
                <td data-label="Recorded Date">${escapeHtml(formatDateTime(row.recordedAt))}</td>
                <td data-label="Category">${escapeHtml(row.contribType)}</td>
                <td data-label="Entry">${escapeHtml(row.kind)} · ${escapeHtml(linkedLabel)}</td>
                <td data-label="Amount" class="align-right mono ${isStruck ? 'amount-struck' : ''}">${escapeHtml(formatZarFromCents(row.amountCents))}</td>
                <td data-label="Status">${renderStatusHtml(row.status, row.kind)}</td>
                <td data-label="Actions" class="align-right">
                  <a href="./contribution-details.html?id=${encodeURIComponent(row.id)}" class="text-link">View details</a>
                </td>
              </tr>
            `;
          })
          .join('')
      : `
          <tr>
            <td colspan="7">
              <div class="empty-state">
                <p class="empty-state-title">No matching contributions</p>
                <p class="empty-state-text">Adjust the type filter, status selector, or search query to view records.</p>
                <button type="button" class="btn btn-secondary" id="reset-filters-btn">Reset Filters</button>
              </div>
            </td>
          </tr>
        `;

    root.innerHTML = `
      <section class="surface-panel" aria-label="Contribution history table">
        <div class="filter-toolbar">
          <div class="segmented-group" role="tablist" aria-label="Contribution type filter">
            ${segmentedButtonsHtml}
          </div>

          <div class="filter-controls-right">
            <input
              type="search"
              id="history-search-input"
              class="search-input"
              placeholder="Search ID, note, or tx hash..."
              value="${escapeHtml(historyFilterState.query)}"
              aria-label="Search contributions"
            />
            <select id="history-status-select" class="select-input" aria-label="Filter by status">
              <option value="All" ${historyFilterState.status === 'All' ? 'selected' : ''}>All statuses</option>
              <option value="Active" ${historyFilterState.status === 'Active' ? 'selected' : ''}>On record only</option>
              <option value="Reversed" ${historyFilterState.status === 'Reversed' ? 'selected' : ''}>Reversed only</option>
            </select>
            <button type="button" class="btn btn-secondary" id="export-csv-btn">Export CSV</button>
          </div>
        </div>

        <div class="totals-bar">
          <div class="totals-bar-item">
            <span class="totals-bar-label">Driver</span>
            <span class="totals-bar-value">${escapeHtml(profile.driver.code)}</span>
          </div>
          <div class="totals-bar-item">
            <span class="totals-bar-label">Matching Entries</span>
            <span class="totals-bar-value">${escapeHtml(filtered.length)}</span>
          </div>
          <div class="totals-bar-item">
            <span class="totals-bar-label">Active Filtered Total</span>
            <span class="totals-bar-value">${escapeHtml(formatZarFromCents(filteredActiveCents))}</span>
          </div>
        </div>

        <div class="table-wrap">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Recorded Date</th>
                <th>Type</th>
                <th>Record Chain</th>
                <th class="align-right">Amount</th>
                <th>Status</th>
                <th class="align-right">Details</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </section>
    `;

    root.querySelectorAll('[data-type-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        historyFilterState.type = btn.getAttribute('data-type-filter');
        renderContributionsPage(false);
      });
    });

    const searchInput = document.getElementById('history-search-input');
    searchInput.addEventListener('input', (e) => {
      historyFilterState.query = e.target.value;
      const cursorPos = e.target.selectionStart;
      renderContributionsPage(false).then(() => {
        const nextInput = document.getElementById('history-search-input');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(cursorPos, cursorPos);
        }
      });
    });

    document.getElementById('history-status-select').addEventListener('change', (e) => {
      historyFilterState.status = e.target.value;
      renderContributionsPage(false);
    });

    document.getElementById('export-csv-btn').addEventListener('click', () => {
      exportCsv(filtered, profile.driver.code);
    });

    const resetBtn = document.getElementById('reset-filters-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        historyFilterState.type = 'All';
        historyFilterState.status = 'All';
        historyFilterState.query = '';
        renderContributionsPage(false);
      });
    }
  } catch (err) {
    root.innerHTML = renderErrorPanel(err?.message, true);
    const retryBtn = document.getElementById('error-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', () => renderContributionsPage(true));
  }
}

/* ============================================================================
   03. TRANSACTION DETAILS & AUDIT CHAIN (contribution-details.html)
============================================================================ */

async function renderContributionDetailsPage() {
  const root = document.getElementById('details-root');
  if (!root) return;

  root.innerHTML = renderLoadingSkeleton(false);

  try {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get('id') || '5';

    const { profile, record, chain } = await fetchContributionById(requestedId);

    if (!record) {
      root.innerHTML = `
        <div class="surface-panel" role="alert">
          <div class="empty-state">
            <h2 class="empty-state-title">Contribution record #${escapeHtml(requestedId)} not found</h2>
            <p class="empty-state-text">Verify the transaction ID from your contribution history or look up a record number between 1 and 16.</p>
            <a href="./contributions.html" class="btn btn-primary">Back to Contribution History</a>
          </div>
        </div>
      `;
      return;
    }

    const isDriverOwner = profile.driver && profile.driver.code === record.memberCode;
    const canAcknowledge =
      isDriverOwner && record.status === 'Active' && record.kind !== 'Reversal' && !record.acknowledged;

    const chainHtml = chain
      .map((step) => {
        const isCurrent = step.id === record.id;
        const reasonLine = step.reasonCode ? ` · Reason: ${step.reasonCode}` : '';
        return `
          <div class="audit-step ${isCurrent ? 'is-current' : ''}">
            <div class="audit-step-kind">
              #${escapeHtml(step.id)} · ${escapeHtml(step.kind)}
            </div>
            <div class="audit-step-main">
              <div class="audit-step-headline">
                <span class="mono ${step.status === 'Reversed' || step.kind === 'Reversal' ? 'amount-struck' : ''}">
                  ${escapeHtml(formatZarFromCents(step.amountCents))}
                </span>
                ${renderStatusHtml(step.status, step.kind)}
              </div>
              <div class="audit-step-meta">
                <span>${escapeHtml(formatDateTime(step.recordedAt))}</span>
                <span aria-hidden="true">·</span>
                <span>${escapeHtml(step.note || 'On-chain ledger entry')}${escapeHtml(reasonLine)}</span>
              </div>
            </div>
            <div class="audit-step-action">
              ${
                isCurrent
                  ? `<span class="panel-subtitle" style="font-weight: 700;">Viewing</span>`
                  : `<a href="./contribution-details.html?id=${encodeURIComponent(step.id)}" class="text-link">Inspect #${escapeHtml(step.id)}</a>`
              }
              <a href="${escapeHtml(getSnowtraceTxUrl(step.txHash))}" target="_blank" rel="noopener noreferrer" class="text-link">
                Snowtrace ${externalLinkSvg()}
              </a>
            </div>
          </div>
        `;
      })
      .join('');

    root.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
        <a href="./contributions.html" class="btn btn-secondary">Back to Contribution History</a>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          ${
            canAcknowledge
              ? `<button type="button" class="btn btn-gold" id="acknowledge-record-btn">Acknowledge Record</button>`
              : ''
          }
          <a href="${escapeHtml(getSnowtraceTxUrl(record.txHash))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
            Verify on Fuji Explorer ${externalLinkSvg()}
          </a>
        </div>
      </div>

      <div id="ack-feedback" class="alert-banner alert-banner-info" hidden></div>

      <section class="surface-panel" aria-labelledby="tx-summary-heading">
        <div class="panel-header">
          <div>
            <h2 id="tx-summary-heading" class="panel-title">Record #${escapeHtml(record.id)} · ${escapeHtml(record.contribType)}</h2>
            <p class="panel-subtitle">Driver ${escapeHtml(record.memberCode)} · ${escapeHtml(record.kind)} entry</p>
          </div>
          ${renderStatusHtml(record.status, record.kind)}
        </div>

        <div class="panel-body">
          <div class="detail-grid">
            <div class="detail-field">
              <span class="detail-label">Amount Recorded</span>
              <span class="detail-value detail-value-lg ${record.status === 'Reversed' || record.kind === 'Reversal' ? 'amount-struck' : ''}">
                ${escapeHtml(formatZarFromCents(record.amountCents))}
              </span>
            </div>

            <div class="detail-field">
              <span class="detail-label">Recording Date</span>
              <span class="detail-value">${escapeHtml(formatDateTime(record.recordedAt))}</span>
            </div>

            <div class="detail-field">
              <span class="detail-label">Driver Visibility Ack</span>
              <span class="detail-value">
                ${
                  record.acknowledged
                    ? 'Acknowledged by driver wallet'
                    : record.status === 'Reversed'
                      ? 'Not applicable (reversed entry)'
                      : 'Pending driver acknowledgment'
                }
              </span>
            </div>

            <div class="detail-field">
              <span class="detail-label">Transaction ID (Fuji Hash)</span>
              <span class="detail-value mono">
                <a href="${escapeHtml(getSnowtraceTxUrl(record.txHash))}" target="_blank" rel="noopener noreferrer" class="text-link">
                  ${escapeHtml(shortenHash(record.txHash))} ${externalLinkSvg()}
                </a>
              </span>
            </div>

            <div class="detail-field">
              <span class="detail-label">Recorded By (Admin Wallet)</span>
              <span class="detail-value mono">
                <a href="${escapeHtml(getSnowtraceAddressUrl(record.recordedBy))}" target="_blank" rel="noopener noreferrer" class="text-link">
                  ${escapeHtml(shortenAddress(record.recordedBy))} ${externalLinkSvg()}
                </a>
              </span>
            </div>

            <div class="detail-field">
              <span class="detail-label">Block Number</span>
              <span class="detail-value mono">${escapeHtml(record.blockNumber || 'Pending')}</span>
            </div>

            <div class="detail-field" style="grid-column: 1 / -1;">
              <span class="detail-label">Ledger Note & On-Chain Note Hash</span>
              <span class="detail-value">${escapeHtml(record.note || 'No note provided')}</span>
              <span class="panel-subtitle mono" style="margin-top: 4px; word-break: break-all;">${escapeHtml(record.noteHash)}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="surface-panel" aria-labelledby="audit-chain-heading">
        <div class="panel-header">
          <div>
            <h2 id="audit-chain-heading" class="panel-title">Reversal and Correction History</h2>
            <p class="panel-subtitle">
              ${
                chain.length > 1
                  ? 'Original records are never deleted or silently edited. All reversals and corrections remain permanently linked below.'
                  : 'This contribution has no reversals or corrections attached.'
              }
            </p>
          </div>
        </div>
        <div class="panel-body">
          <div class="audit-chain-list">
            ${chainHtml}
          </div>
        </div>
      </section>
    `;

    const ackBtn = document.getElementById('acknowledge-record-btn');
    if (ackBtn) {
      ackBtn.addEventListener('click', async () => {
        ackBtn.disabled = true;
        ackBtn.textContent = 'Recording acknowledgment...';
        const feedback = document.getElementById('ack-feedback');
        try {
          const res = await acknowledgeContributionRecord(record.id);
          feedback.textContent =
            res.mode === 'fuji-contract'
              ? `Acknowledgment confirmed on Fuji (${shortenHash(res.txHash)}).`
              : 'Record marked as acknowledged by your driver wallet.';
          feedback.hidden = false;
          await renderContributionDetailsPage();
        } catch (err) {
          feedback.className = 'alert-banner alert-banner-error';
          feedback.textContent = err?.message || 'Unable to acknowledge record.';
          feedback.hidden = false;
          ackBtn.disabled = false;
          ackBtn.textContent = 'Acknowledge Record';
        }
      });
    }
  } catch (err) {
    root.innerHTML = renderErrorPanel(err?.message, true);
    const retryBtn = document.getElementById('error-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', renderContributionDetailsPage);
  }
}

/* ============================================================================
   04. DRIVER PROFILE (profile.html)
============================================================================ */

async function renderProfilePage() {
  const root = document.getElementById('profile-root');
  if (!root) return;

  root.innerHTML = renderLoadingSkeleton(false);

  try {
    const profile = await fetchDriverProfile();

    if (!profile.connected || !profile.driver) {
      root.innerHTML = `
        <div class="surface-panel">
          <div class="empty-state">
            <h2 class="empty-state-title">No driver profile active</h2>
            <p class="empty-state-text">Connect your wallet or choose a Demo Driver Profile to inspect your reference code, bound address, and association details.</p>
            <button type="button" class="btn btn-gold" id="profile-connect-btn">Connect Driver Wallet</button>
          </div>
        </div>
      `;
      document.getElementById('profile-connect-btn').addEventListener('click', openWalletModal);
      return;
    }

    const d = profile.driver;

    root.innerHTML = `
      <div class="profile-grid">
        <section class="surface-panel" aria-labelledby="driver-identity-heading">
          <div class="panel-header">
            <div>
              <h2 id="driver-identity-heading" class="panel-title">Driver Identity</h2>
              <p class="panel-subtitle">Opaque on-chain reference · no personal names or IDs stored on-chain</p>
            </div>
            <span class="status-label ${d.active ? 'status-active' : 'status-reversed'}">
              ${d.active ? 'Active Account' : 'Deactivated Account'}
            </span>
          </div>
          <div class="panel-body">
            <div class="profile-kv-list">
              <div class="profile-kv-row">
                <span class="profile-kv-key">Driver Reference Code</span>
                <span class="profile-kv-val mono">${escapeHtml(d.code)}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">On-Chain Member Key (bytes32)</span>
                <span class="profile-kv-val mono">${escapeHtml(shortenHash(d.memberRef))}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Connected Wallet</span>
                <span class="profile-kv-val mono">
                  <a href="${escapeHtml(getSnowtraceAddressUrl(d.wallet))}" target="_blank" rel="noopener noreferrer" class="text-link">
                    ${escapeHtml(d.wallet)} ${externalLinkSvg()}
                  </a>
                </span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Assigned Route / Rank</span>
                <span class="profile-kv-val">${escapeHtml(d.routeLabel)}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Registration Date</span>
                <span class="profile-kv-val">${escapeHtml(formatShortDate(d.registeredAt))}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Account Status</span>
                <span class="profile-kv-val">${d.active ? 'Active — eligible for contribution logging' : 'Deactivated — historical read-only access'}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="surface-panel" aria-labelledby="association-info-heading">
          <div class="panel-header">
            <div>
              <h2 id="association-info-heading" class="panel-title">Association Information</h2>
              <p class="panel-subtitle">Single-association contract deployment details</p>
            </div>
          </div>
          <div class="panel-body">
            <div class="profile-kv-list">
              <div class="profile-kv-row">
                <span class="profile-kv-key">Association Name</span>
                <span class="profile-kv-val">${escapeHtml(ASSOCIATION_CONFIG.name)}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Association Name Hash</span>
                <span class="profile-kv-val mono">${escapeHtml(shortenHash(ASSOCIATION_CONFIG.nameHash))}</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Admin Recorder Wallet</span>
                <span class="profile-kv-val mono">
                  <a href="${escapeHtml(getSnowtraceAddressUrl(ASSOCIATION_CONFIG.adminAddress))}" target="_blank" rel="noopener noreferrer" class="text-link">
                    ${escapeHtml(shortenAddress(ASSOCIATION_CONFIG.adminAddress))} ${externalLinkSvg()}
                  </a>
                </span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Ledger Network</span>
                <span class="profile-kv-val">${escapeHtml(FUJI_CHAIN.chainName)} (${escapeHtml(FUJI_CHAIN.chainId)})</span>
              </div>
              <div class="profile-kv-row">
                <span class="profile-kv-key">Contract Address</span>
                <span class="profile-kv-val mono">
                  ${
                    ASSOCIATION_CONFIG.contractAddress
                      ? `<a href="${escapeHtml(getSnowtraceAddressUrl(ASSOCIATION_CONFIG.contractAddress))}" target="_blank" rel="noopener noreferrer" class="text-link">${escapeHtml(shortenAddress(ASSOCIATION_CONFIG.contractAddress))} ${externalLinkSvg()}</a>`
                      : 'Demo Mode (awaiting Fuji contract address)'
                  }
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  } catch (err) {
    root.innerHTML = renderErrorPanel(err?.message, true);
    const retryBtn = document.getElementById('error-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', renderProfilePage);
  }
}

/* ============================================================================
   PUBLIC TRANSPARENCY LEDGER (transparency.html)
============================================================================ */

async function renderTransparencyPage() {
  const root = document.getElementById('transparency-root');
  if (!root) return;

  root.innerHTML = renderLoadingSkeleton(true);

  try {
    const { stats, memberSummaries, recentRecords } = await fetchAssociationTransparency();

    const entryCardsHtml = recentRecords
      .map((r) => {
        const isStruck = r.status === 'Reversed' || r.kind === 'Reversal';
        return `
          <a href="./contribution-details.html?id=${encodeURIComponent(r.id)}" class="entry-card">
            <div class="entry-card-left">
              <span class="entry-card-title">${escapeHtml(r.contribType)}</span>
              <div class="entry-card-meta">
                <span class="mono">#${escapeHtml(r.id)}</span>
                <span aria-hidden="true">·</span>
                <span>${escapeHtml(formatShortDate(r.recordedAt))}</span>
                <span aria-hidden="true">·</span>
                <span class="mono">ref ${escapeHtml(shortenHash(r.memberRef))}</span>
              </div>
            </div>
            <div class="entry-card-right">
              <span class="entry-card-amount ${isStruck ? 'amount-struck' : ''}">${escapeHtml(formatZarFromCents(r.amountCents))}</span>
              ${renderStatusHtml(r.status, r.kind)}
            </div>
          </a>
        `;
      })
      .join('');

    const memberRowsHtml = memberSummaries
      .map(
        (m) => `
        <tr>
          <td data-label="Driver Ref" class="mono">${escapeHtml(m.code)}</td>
          <td data-label="Hashed Ref" class="mono">${escapeHtml(shortenHash(m.memberRef))}</td>
          <td data-label="Active Entries" class="align-right mono">${escapeHtml(m.activeEntries)}</td>
          <td data-label="Reversed" class="align-right mono">${escapeHtml(m.reversedEntries)}</td>
          <td data-label="Active Total" class="align-right mono">${escapeHtml(formatZarFromCents(m.activeTotalCents))}</td>
          <td data-label="Status">${m.active ? '<span class="status-label status-active">Active</span>' : '<span class="status-label status-reversed">Deactivated</span>'}</td>
        </tr>
      `
      )
      .join('');

    root.innerHTML = `
      <section class="hero-ledger-card" aria-label="Public association ledger summary">
        <div class="hero-ledger-top">
          <div>
            <div class="hero-ledger-label">Total recorded (reversals excluded)</div>
            <div class="hero-ledger-amount">${escapeHtml(formatZarFromCents(stats.totalActiveCents))}</div>
          </div>
          <div class="hero-ledger-driver-meta">
            <span class="hero-driver-code">${escapeHtml(ASSOCIATION_CONFIG.name)}</span>
            <span class="hero-driver-sub">Open to anyone · no wallet needed</span>
          </div>
        </div>

        <div class="hero-subtiles">
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.memberCount)}</span>
            <span class="hero-subtile-label">members</span>
          </div>
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.totalRecords)}</span>
            <span class="hero-subtile-label">ledger entries</span>
          </div>
          <div class="hero-subtile">
            <span class="hero-subtile-value">${escapeHtml(stats.reversedCount)}</span>
            <span class="hero-subtile-label">immutable reversals</span>
          </div>
        </div>
      </section>

      <section class="lookup-section" aria-labelledby="public-lookup-heading">
        <h2 id="public-lookup-heading" class="section-heading-display">Look Up a Record</h2>
        <form id="public-lookup-form" class="lookup-form" novalidate>
          <input
            type="number"
            min="1"
            step="1"
            id="public-lookup-input"
            class="lookup-input"
            placeholder="Record number (1–${escapeHtml(stats.totalRecords)})"
            aria-label="Record number"
          />
          <button type="submit" class="lookup-btn">Find</button>
        </form>
        <div id="public-lookup-error" class="alert-banner alert-banner-error" role="alert" hidden></div>
      </section>

      <section aria-labelledby="public-entries-heading">
        <h2 id="public-entries-heading" class="section-heading-display">Recent Entries</h2>
        <p class="page-subtitle" style="margin-bottom: 14px;">Members appear as hashed references. No names or wallet addresses are listed here.</p>
        <div class="entry-card-list">
          ${entryCardsHtml}
        </div>
      </section>

      <section class="surface-panel" aria-labelledby="member-totals-heading">
        <div class="panel-header">
          <div>
            <h2 id="member-totals-heading" class="panel-title">Anonymised Member Totals</h2>
            <p class="panel-subtitle">Standing by opaque reference code</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Driver Ref</th>
                <th>Hashed Ref</th>
                <th class="align-right">Active Entries</th>
                <th class="align-right">Reversed</th>
                <th class="align-right">Active Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${memberRowsHtml}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const lookupForm = document.getElementById('public-lookup-form');
    const lookupInput = document.getElementById('public-lookup-input');
    const lookupError = document.getElementById('public-lookup-error');

    if (lookupForm) {
      lookupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        lookupError.hidden = true;
        const val = String(lookupInput.value || '').trim();
        const num = Number(val);

        if (!val || !Number.isInteger(num) || num <= 0) {
          lookupError.textContent = `Enter a valid record number between 1 and ${stats.totalRecords}.`;
          lookupError.hidden = false;
          return;
        }

        const result = await fetchContributionById(num);
        if (!result.record) {
          lookupError.textContent = `Record #${num} was not found. Enter a record number between 1 and ${stats.totalRecords}.`;
          lookupError.hidden = false;
          return;
        }

        window.location.href = `./contribution-details.html?id=${encodeURIComponent(num)}`;
      });
    }
  } catch (err) {
    root.innerHTML = renderErrorPanel(err?.message, true);
    const retryBtn = document.getElementById('error-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', renderTransparencyPage);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initShell();
  const page = document.body.dataset.page;

  const renderCurrent = async () => {
    if (page === 'contributions') await renderContributionsPage(true);
    if (page === 'details') await renderContributionDetailsPage();
    if (page === 'profile') await renderProfilePage();
    if (page === 'transparency') await renderTransparencyPage();
  };

  await renderCurrent();
  window.addEventListener('taxiledger:wallet-changed', renderCurrent);
});
