/* TaxiLedger Association Admin — app (router, views, demo ledger or Fuji) */
import { EXPLORER, ADMIN, NAME_HASH, TYPES, REASONS, ASSOCIATION_CONFIG } from './config.js';
import { ledgerService } from './ledger-service.js';
import { noteToHash } from '../../js/encoding.js';
import {
  listPendingRequests,
  removePendingRequest,
  setRecordDraft,
  consumeRecordDraft,
} from '../../js/pending-requests.js';

  var LIVE = ledgerService.isLive();


  /* ---------- helpers ---------- */
  function hex(seed, n) {
    var h = 2166136261 >>> 0, out = '';
    for (var i = 0; out.length < n; i++) {
      var s = seed + ':' + i;
      for (var j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; }
      out += ('00000000' + h.toString(16)).slice(-8);
    }
    return out.slice(0, n);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function zar(c) {
    var neg = c < 0; c = Math.abs(c);
    var r = Math.floor(c / 100), p = ('0' + (c % 100)).slice(-2);
    return (neg ? '-' : '') + 'R ' + String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + '.' + p;
  }
  function when(ts, short) {
    var d = new Date(ts * 1000);
    var o = short ? { day: '2-digit', month: 'short', year: 'numeric' } : { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };
    try { o.timeZone = 'Africa/Johannesburg'; return d.toLocaleString('en-GB', o).replace(',', short ? '' : ','); } catch (e) { return d.toISOString().slice(0, 16); }
  }
  function shortAddr(a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : 'Not linked'; }
  function ts(y, m, d, h, mi) { return Math.floor(Date.UTC(y, m - 1, d, h - 2, mi || 0) / 1000); }

  var ICON = {
    dash: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    plus: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    pause: '<circle cx="12" cy="12" r="10"/><line x1="10" y1="15" x2="10" y2="9"/><line x1="14" y1="15" x2="14" y2="9"/>',
    warn: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    out: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
  };
  function ic(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[n] + '</svg>'; }

  /* ---------- ledger state (demo seed or chain via ledger-service) ---------- */
  var members = [];
  var ledger = [];
  var blockNo = 38410214;

  function initDemoLedger() {
  var membersSeed = [
    { code: 'JHB-001', wallet: '0x71C984E210D4F2a718b9C5E3021a774890B23A42', active: true, at: ts(2026, 11, 1, 9) },
    { code: 'JHB-002', wallet: '0x3A91C045B8E12f99A7D33104cE5819F0217B8E14', active: true, at: ts(2026, 11, 3, 10) },
    { code: 'JHB-003', wallet: '0x9D40E112A7B88c32F1049920dB1174C890E21F08', active: false, at: ts(2026, 10, 1, 9) },
    { code: 'JHB-004', wallet: '0x6F20B418D1A93c44E8B21094aC7712E34901A411', active: true, at: ts(2026, 11, 6, 11) },
    { code: 'JHB-005', wallet: '', active: true, at: ts(2026, 11, 8, 8, 30) }
  ];
  members = membersSeed;
  [
    ['JHB-003', 50000, 'Membership', ts(2026, 10, 3, 9, 15), 'Annual membership fee'],
    ['JHB-001', 50000, 'Membership', ts(2026, 11, 2, 9, 40), 'Annual membership fee'],
    ['JHB-002', 50000, 'Membership', ts(2026, 11, 3, 10, 20), 'Annual membership fee'],
    ['JHB-001', 35000, 'Monthly', ts(2026, 11, 5, 8, 55), 'November rank levy'],
    ['JHB-002', 35000, 'Monthly', ts(2026, 11, 6, 9, 5), 'November rank levy'],
    ['JHB-004', 50000, 'Membership', ts(2026, 11, 7, 12, 10), 'Annual membership fee'],
    ['JHB-005', 50000, 'Membership', ts(2026, 11, 8, 9, 0), 'Annual membership fee']
  ].forEach(function (a) { addRow({ code: a[0], cents: a[1], type: a[2], ts: a[3], note: a[4], status: 'Active', kind: 'Contribution' }); });
  var wrong = addRow({ code: 'JHB-001', cents: 50000, type: 'Monthly', ts: ts(2026, 11, 10, 14, 5), note: 'Mid-month rank contribution', status: 'Reversed', kind: 'Contribution', reason: 'AMOUNT_ENTRY_ERROR' });
  addRow({ code: 'JHB-001', cents: 50000, type: 'Monthly', ts: ts(2026, 11, 10, 15, 2), note: 'Reversal of #' + wrong.id + ': cash book shows R 1 000.00 received', status: 'Reversed', kind: 'Reversal', relatedId: wrong.id, reason: 'AMOUNT_ENTRY_ERROR' });
  addRow({ code: 'JHB-001', cents: 100000, type: 'Monthly', ts: ts(2026, 11, 10, 15, 4), note: 'Corrected amount per cash book', status: 'Active', kind: 'Correction', relatedId: wrong.id });
  [
    ['JHB-004', 35000, 'Monthly', ts(2026, 11, 12, 8, 40), 'November rank levy'],
    ['JHB-005', 35000, 'Monthly', ts(2026, 11, 13, 9, 25), 'November rank levy'],
    ['JHB-002', 120000, 'Maintenance', ts(2026, 11, 17, 13, 0), 'Rank shelter repair levy'],
    ['JHB-004', 15000, 'Other', ts(2026, 11, 20, 10, 30), 'Marshal uniform contribution'],
    ['JHB-005', 80000, 'Maintenance', ts(2026, 11, 24, 11, 45), 'Rank paving levy'],
    ['JHB-002', 35000, 'Monthly', ts(2026, 11, 27, 8, 50), 'December rank levy (early)']
  ].forEach(function (a) { addRow({ code: a[0], cents: a[1], type: a[2], ts: a[3], note: a[4], status: 'Active', kind: 'Contribution' }); });
  }

  function addRow(r) {
    r.id = ledger.length + 1;
    r.noteHash = '0x' + hex('note' + r.id + r.note, 64);
    r.tx = '0x' + hex('tx' + r.id + r.ts, 64);
    blockNo += 1800 + (r.id * 37) % 900;
    r.block = blockNo;
    r.reason = r.reason || '';
    r.relatedId = r.relatedId || 0;
    ledger.push(r);
    return r;
  }

  if (!LIVE) initDemoLedger();

  function syncFromService() {
    if (!LIVE) return;
    members = ledgerService.members;
    ledger = ledgerService.ledger;
  }

  function updateModeBanner() {
    var el = document.querySelector('.mode');
    if (!el) return;
    if (LIVE) {
      el.textContent = 'LIVE · ' + ASSOCIATION_CONFIG.deployedNetwork + ' · contract ' + ASSOCIATION_CONFIG.contractAddress.slice(0, 10) + '…' + ASSOCIATION_CONFIG.contractAddress.slice(-6);
      el.classList.add('live');
    }
  }

  var connected = !LIVE;
  var walletBusy = false;
  var filter = { type: 'All', status: 'All', member: 'All', q: '' };
  var panelOpen = null; // 'reverse' | 'correct'

  /* ---------- derived ---------- */
  function memberTotal(code) { return ledger.reduce(function (s, r) { return s + (r.code === code && r.status === 'Active' ? r.cents : 0); }, 0); }
  function memberCount(code) { return ledger.filter(function (r) { return r.code === code; }).length; }
  function stats() {
    var active = ledger.filter(function (r) { return r.status === 'Active'; });
    var byType = {}; TYPES.forEach(function (t) { byType[t] = { cents: 0, n: 0 }; });
    active.forEach(function (r) { byType[r.type].cents += r.cents; byType[r.type].n++; });
    return {
      total: active.reduce(function (s, r) { return s + r.cents; }, 0),
      activeMembers: members.filter(function (m) { return m.active; }).length,
      rows: ledger.length,
      reversals: ledger.filter(function (r) { return r.kind === 'Reversal'; }),
      corrections: ledger.filter(function (r) { return r.kind === 'Correction'; }),
      superseded: ledger.filter(function (r) { return r.kind === 'Contribution' && r.status === 'Reversed'; }).reduce(function (s, r) { return s + r.cents; }, 0),
      byType: byType
    };
  }
  function chainFor(r) {
    var root = r.kind === 'Contribution' ? r.id : r.relatedId;
    return ledger.filter(function (x) { return x.id === root || x.relatedId === root; }).sort(function (a, b) { return a.id - b.id; });
  }
  function hasCorrection(id) { return ledger.some(function (x) { return x.kind === 'Correction' && x.relatedId === id; }); }

  function statusHtml(r) {
    if (r.kind === 'Reversal') return '<span class="status s-bad">' + ic('undo') + 'Reversal</span>';
    if (r.status === 'Reversed') return '<span class="status s-bad">' + ic('undo') + 'Reversed</span>';
    if (r.kind === 'Correction') return '<span class="status s-fix">' + ic('edit') + 'Correction</span>';
    return '<span class="status s-ok">' + ic('check') + 'Active</span>';
  }
  function amtHtml(r) { return r.status === 'Reversed' ? '<span class="struck">' + zar(r.cents) + '</span>' : zar(r.cents); }
  function txLink(h, label) {
    if (!h || !h.startsWith('0x') || h.length < 10) return '<span class="s-mute">—</span>';
    return '<a class="link mono" style="font-size:.8125rem" href="' + EXPLORER + '/tx/' + h + '" target="_blank" rel="noopener noreferrer">' + (label || h.slice(0, 10) + '…' + h.slice(-6)) + ' ' + '<span aria-hidden="true">↗</span></a>';
  }

  /* ---------- toasts & signing ---------- */
  function toast(kind, title, body, tx) {
    var el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = '<b>' + esc(title) + '</b>' + (body ? '<div>' + esc(body) + '</div>' : '') + (tx ? '<a href="' + EXPLORER + '/tx/' + tx + '" target="_blank" rel="noopener noreferrer">' + tx.slice(0, 14) + '…' + tx.slice(-8) + ' ↗</a>' : '');
    document.getElementById('toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, kind === 'ok' ? 7000 : 5000);
    return el;
  }
  function sign(label, run) {
  var walletOk = LIVE ? ledgerService.isConnected() : connected;
  if (!walletOk) {
    toast('err', 'Wallet not connected', 'Click Connect Wallet in the header, approve the admin account in MetaMask, then try again (' + label + ').');
    return;
  }
  var pending = toast('', 'Waiting for wallet signature…', label);
  if (LIVE) {
    Promise.resolve().then(function () { return run(); }).then(function (tx) {
      pending.remove();
      toast('ok', 'Transaction confirmed', label, tx);
      syncFromService();
      route();
    }).catch(function (e) {
      pending.remove();
      toast('err', 'Transaction failed', (e && e.message) || String(e));
    });
    return;
  }
  setTimeout(function () {
    pending.remove();
    var tx = run();
    toast('ok', 'Recorded on the demo ledger', label, tx);
  }, 900);
  }

  /* ---------- views ---------- */
  // TODO(contract): replace sign() + the members/ledger arrays with ethers calls to TaxiLedger.sol (see docs/README.md)
  var NAV = [
    ['dashboard', 'Dashboard', 'dash'], ['members', 'Members', 'users'], ['record', 'Record Contribution', 'plus'],
    ['contributions', 'Contributions', 'list'], ['contract-info', 'Contract & Network', 'cog']
  ];

  function pageHead(t, s, right) { return '<div class="page-head"><div><h1 class="title">' + t + '</h1><p class="sub">' + s + '</p></div>' + (right || '') + '</div>'; }

  function pendingRequestsPanel() {
    var pending = listPendingRequests().filter(function (r) { return r.status === 'pending'; });
    if (!pending.length) return '';
    return '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Driver contribution requests</h2><p class="panel-sub">Queued from the driver portal. Record on the ledger, then reverse or correct mistakes from the contribution detail view.</p></div></div><div class="table-wrap"><table class="tbl" style="min-width:720px"><thead><tr><th>When</th><th>Member</th><th>Type</th><th class="r">ZAR</th><th>Note</th><th></th></tr></thead><tbody>' +
      pending.map(function (r) {
        return '<tr><td class="num">' + when(r.createdAt || Math.floor(Date.now() / 1000), true) + '</td><td class="mono"><b>' + esc(r.memberCode) + '</b></td><td>' + esc(r.type) + '</td><td class="r num">' + zar(r.amountCents) + '</td><td>' + esc(r.note || '') + '</td><td class="r" style="white-space:nowrap"><button type="button" class="btn btn-gold btn-sm" data-act="fulfill-request" data-id="' + esc(r.id) + '">Record</button> <button type="button" class="btn btn-sec btn-sm" data-act="dismiss-request" data-id="' + esc(r.id) + '">Dismiss</button></td></tr>';
      }).join('') +
      '</tbody></table></div></section>';
  }

  function applyRecordFormDraft() {
    var draft = consumeRecordDraft();
    if (!draft) return;
    var memberSel = document.getElementById('r-member');
    if (memberSel && draft.code) {
      var found = false;
      for (var i = 0; i < memberSel.options.length; i++) {
        if (memberSel.options[i].value === draft.code) {
          memberSel.selectedIndex = i;
          found = true;
          break;
        }
      }
      if (!found) {
        var opt = document.createElement('option');
        opt.value = draft.code;
        opt.textContent = draft.code;
        memberSel.appendChild(opt);
        memberSel.value = draft.code;
      }
    }
    if (draft.type) {
      var typeEl = document.getElementById('r-type');
      if (typeEl) typeEl.value = draft.type;
    }
    if (draft.amountZar) {
      var amtEl = document.getElementById('r-amount');
      if (amtEl) amtEl.value = draft.amountZar;
    }
    if (draft.note) {
      var noteEl = document.getElementById('r-note');
      var hashEl = document.getElementById('r-hash');
      if (noteEl) noteEl.value = draft.note;
      if (hashEl) hashEl.value = LIVE ? noteToHash(draft.note) : '0x' + hex('note' + draft.note, 64);
    }
    var form = document.getElementById('record-form');
    if (form && draft.requestId) form.dataset.requestId = draft.requestId;
  }

  function vDashboard() {
    var s = stats();
    var maxCat = Math.max.apply(null, TYPES.map(function (t) { return s.byType[t].cents; }).concat([1]));
    var standings = members.slice().sort(function (a, b) { return memberTotal(b.code) - memberTotal(a.code); });
    var recent = ledger.slice().sort(function (a, b) { return b.id - a.id; }).slice(0, 6);
    return pageHead('Association Dashboard', 'Everything the administrator has logged for Gauteng Demo Taxi Association, as it stands on the ledger.',
      '<a class="btn btn-gold" href="#record">' + ic('plus') + 'Record contribution</a>') +
      pendingRequestsPanel() +
      '<section class="hero" aria-label="Association summary"><div class="hero-top"><div><div class="hero-label">Total active recorded</div><div class="hero-amt">' + zar(s.total) + '</div></div>' +
      '<div class="hero-meta"><div class="code">GAUTENG DEMO</div><div class="small">Admin ' + shortAddr(ADMIN) + '</div></div></div>' +
      '<div class="subtiles"><div class="subtile"><span class="v">' + s.activeMembers + '</span><span class="l">Active members</span></div>' +
      '<div class="subtile"><span class="v">' + s.rows + '</span><span class="l">Ledger rows</span></div>' +
      '<div class="subtile"><span class="v">' + s.reversals.length + '</span><span class="l">Reversals logged</span></div></div></section>' +
      '<section class="kpis" aria-label="Key figures">' +
      '<div class="kpi"><span class="l">Members registered</span><span class="v">' + members.length + '</span><span class="s">' + (members.length - s.activeMembers) + ' deactivated</span></div>' +
      '<div class="kpi"><span class="l">Active contributions</span><span class="v">' + ledger.filter(function (r) { return r.status === 'Active'; }).length + '</span><span class="s">excluding reversed rows</span></div>' +
      '<div class="kpi"><span class="l">Superseded amount</span><span class="v">' + zar(s.superseded) + '</span><span class="s">kept visible, not counted</span></div>' +
      '<div class="kpi"><span class="l">Corrections</span><span class="v">' + s.corrections.length + '</span><span class="s">linked to a reversed row</span></div></section>' +
      '<div class="split"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Recent activity</h2><p class="panel-sub">Latest six ledger rows</p></div><a class="link" href="#contributions">View all →</a></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>ID</th><th>Member</th><th>Type</th><th class="r">Amount</th><th>Status</th><th>Recorded</th></tr></thead><tbody>' +
      recent.map(function (r) { return '<tr><td><a class="link mono" href="#contribution-' + r.id + '">#' + r.id + '</a></td><td class="mono">' + r.code + '</td><td>' + r.type + '</td><td class="r num">' + amtHtml(r) + '</td><td>' + statusHtml(r) + '</td><td class="num">' + when(r.ts, true) + '</td></tr>'; }).join('') +
      '</tbody></table></div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">By category</h2><p class="panel-sub">Active totals only</p></div></div><div class="panel-body"><div class="cat">' +
      TYPES.map(function (t) { var b = s.byType[t]; return '<div class="cat-row"><div class="top"><span class="name">' + t + '<span class="cnt">' + b.n + (b.n === 1 ? ' entry' : ' entries') + '</span></span><span class="amt">' + zar(b.cents) + '</span></div><div class="bar" role="img" aria-label="' + t + ' share"><i style="width:' + Math.round(b.cents / maxCat * 100) + '%"></i></div></div>'; }).join('') +
      '</div></div></section></div>' +
      '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Member standings</h2><p class="panel-sub">Active totals per member reference</p></div><a class="link" href="#members">Manage members →</a></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Member</th><th>Wallet</th><th>Status</th><th class="r">Entries</th><th class="r">Active total</th></tr></thead><tbody>' +
      standings.map(function (m) { return '<tr><td class="mono"><b>' + m.code + '</b></td><td class="mono">' + shortAddr(m.wallet) + '</td><td>' + memberStatus(m) + '</td><td class="r num">' + memberCount(m.code) + '</td><td class="r num"><b>' + zar(memberTotal(m.code)) + '</b></td></tr>'; }).join('') +
      '</tbody></table></div></section>';
  }
  function memberStatus(m) { return m.active ? '<span class="status s-ok">' + ic('check') + 'Active</span>' : '<span class="status s-mute">' + ic('pause') + 'Deactivated</span>'; }

  function vMembers() {
    var loadHint = LIVE && !members.length
      ? '<div class="alert info" style="margin-bottom:16px">' + ic('info') + '<span>No members loaded yet. Click <strong>Scan chain for members</strong> (uses public Fuji RPC, not your wallet), or register below.</span></div>'
      : '';
    return pageHead('Members', 'Drivers are stored as opaque reference codes. No names, ID numbers or phone numbers go on the chain.',
      LIVE ? '<button type="button" class="btn btn-sec" data-act="refresh-chain">' + ic('list') + 'Reload ledger</button> <button type="button" class="btn btn-ghost btn-sec" data-act="deep-scan-members">' + ic('users') + 'Scan chain for members</button>' : '') +
      loadHint +
      '<div class="split"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Registered members</h2><p class="panel-sub">' + members.length + ' on this ledger</p></div></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>Reference</th><th>Wallet</th><th>Registered</th><th>Status</th><th class="r">Active total</th><th></th></tr></thead><tbody>' +
      members.map(function (m) { return '<tr><td class="mono"><b>' + m.code + '</b></td><td class="mono">' + (m.wallet ? shortAddr(m.wallet) : '<span class="s-mute">Not linked</span>') + '</td><td class="num">' + when(m.at, true) + '</td><td>' + memberStatus(m) + '</td><td class="r num">' + zar(memberTotal(m.code)) + '</td><td class="r">' + (m.active ? '<button type="button" class="btn btn-sec btn-sm" data-act="deactivate" data-code="' + m.code + '">Deactivate</button>' : '') + '</td></tr>'; }).join('') +
      '</tbody></table></div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Register member</h2><p class="panel-sub">Calls registerMember(ref, wallet)</p></div></div><form class="panel-body" id="member-form" novalidate><div class="form-grid" style="grid-template-columns:minmax(0,1fr)">' +
      '<div class="field"><label for="m-code">Member code</label><input class="in mono" id="m-code" placeholder="JHB-006" autocomplete="off" maxlength="12"><span class="hint">Stored on-chain as a bytes32 hash of this code.</span><span class="err" id="m-code-err" hidden></span></div>' +
      '<div class="field"><label for="m-wallet">Wallet address <span style="font-weight:500;color:var(--text-muted)">(optional)</span></label><input class="in mono" id="m-wallet" placeholder="0x… or leave empty" autocomplete="off"><span class="hint">Needed later for the member to view their own history.</span><span class="err" id="m-wallet-err" hidden></span></div>' +
      '<button class="btn btn-gold" type="submit">' + ic('plus') + 'Register member</button></div></form></section></div>';
  }

  function vRecord() {
    var opts = members.filter(function (m) { return m.active; });
    return pageHead('Record Contribution', 'Log a contribution you already received outside the app, in cash or by EFT.') +
      '<div class="alert info">' + ic('info') + '<span>This writes an on-chain record of what you logged. It does not move money and it is not proof of payment.</span></div>' +
      '<section class="panel" style="max-width:720px"><div class="panel-head"><div><h2 class="panel-title">New entry</h2><p class="panel-sub">Calls recordContribution(ref, amount, type, noteHash)</p></div></div>' +
      '<form class="panel-body" id="record-form" novalidate><div class="form-grid">' +
      '<div class="field"><label for="r-member">Member</label><select class="in" id="r-member">' + opts.map(function (m) { return '<option value="' + m.code + '">' + m.code + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="r-type">Type</label><select class="in" id="r-type">' + TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="r-amount">Amount (ZAR)</label><div class="amount-wrap"><span>R</span><input class="in" id="r-amount" inputmode="decimal" placeholder="350.00" autocomplete="off"></div><span class="hint">Stored as whole cents.</span><span class="err" id="r-amount-err" hidden></span></div>' +
      '<div class="field"><label for="r-hash">Note hash preview</label><input class="in mono" id="r-hash" readonly value="0x…" style="font-size:.8125rem"><span class="hint">Only the hash of your note goes on-chain.</span></div>' +
      '<div class="field full"><label for="r-note">Note</label><textarea class="in" id="r-note" maxlength="120" placeholder="e.g. December rank levy, paid in cash at the rank"></textarea></div>' +
      '</div><div class="actions" style="margin-top:20px"><button class="btn btn-gold" type="submit">Sign &amp; record</button><a class="btn btn-ghost btn-sec" href="#contributions">Cancel</a></div></form></section>';
  }

  function filteredRows() {
    var q = filter.q.trim().toLowerCase();
    return ledger.filter(function (r) {
      if (filter.type !== 'All' && r.type !== filter.type) return false;
      if (filter.status === 'Active' && r.status !== 'Active') return false;
      if (filter.status === 'Reversed' && r.status !== 'Reversed') return false;
      if (filter.member !== 'All' && r.code !== filter.member) return false;
      if (q && (String(r.id) !== q.replace('#', '')) && r.note.toLowerCase().indexOf(q) < 0 && r.tx.toLowerCase().indexOf(q) < 0 && r.code.toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) { return b.id - a.id; });
  }
  function rowsHtml() {
    var rows = filteredRows();
    if (!rows.length) return '<div class="empty"><h3>No matching entries</h3><p>Nothing on the ledger matches these filters. Clear a filter or record a new contribution.</p></div>';
    return '<div class="table-wrap"><table class="tbl" style="min-width:760px"><thead><tr><th>ID</th><th>Member</th><th>Type</th><th>Kind</th><th class="r">Amount</th><th>Status</th><th>Recorded</th><th>Tx</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var rel = r.relatedId ? ' <span class="pill">↳ #' + r.relatedId + '</span>' : '';
        return '<tr><td><a class="link mono" href="#contribution-' + r.id + '">#' + r.id + '</a></td><td class="mono">' + r.code + '</td><td>' + r.type + '</td><td>' + r.kind + rel + '</td><td class="r num">' + amtHtml(r) + '</td><td>' + statusHtml(r) + '</td><td class="num">' + when(r.ts, true) + '</td><td>' + txLink(r.tx) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function vContributions() {
    var segs = ['All'].concat(TYPES);
    return pageHead('Contributions', 'Full ledger. Reversed rows stay visible and are left out of every total.', '<a class="btn btn-gold" href="#record">' + ic('plus') + 'Record contribution</a>') +
      '<section class="panel"><div class="panel-head"><div class="toolbar" style="width:100%">' +
      '<div class="seg" role="group" aria-label="Filter by type" id="seg-type">' + segs.map(function (t) { return '<button type="button" data-seg="' + t + '" class="' + (filter.type === t ? 'on' : '') + '" aria-pressed="' + (filter.type === t) + '">' + t + '</button>'; }).join('') + '</div>' +
      '<select class="in" id="f-status" style="width:auto;min-height:40px" aria-label="Status"><option value="All">All statuses</option><option value="Active"' + (filter.status === 'Active' ? ' selected' : '') + '>Active</option><option value="Reversed"' + (filter.status === 'Reversed' ? ' selected' : '') + '>Reversed</option></select>' +
      '<select class="in" id="f-member" style="width:auto;min-height:40px" aria-label="Member"><option value="All">All members</option>' + members.map(function (m) { return '<option' + (filter.member === m.code ? ' selected' : '') + '>' + m.code + '</option>'; }).join('') + '</select>' +
      '<input class="in" id="f-q" type="search" placeholder="Search ID, note or tx hash" value="' + esc(filter.q) + '" style="flex:1;min-width:200px;min-height:40px" aria-label="Search"></div></div>' +
      '<div id="rows">' + rowsHtml() + '</div></section>';
  }

  function vDetail(id) {
    var r = ledger.filter(function (x) { return x.id === id; })[0];
    if (!r) return pageHead('Not found', 'No ledger row #' + id + ' exists.', '<a class="btn btn-sec" href="#contributions">Back to contributions</a>');
    var chain = chainFor(r);
    var m = members.filter(function (x) { return x.code === r.code; })[0];
    var reasonLabel = (REASONS.filter(function (x) { return x[0] === r.reason; })[0] || [0, r.reason])[1];
    var actions = '';
    if (r.kind === 'Contribution' && r.status === 'Active') {
      actions = '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Correct this record</h2><p class="panel-sub">Entries are never edited. A reversal keeps this row visible, then you add a correction.</p></div>' +
        (panelOpen === 'reverse' ? '' : '<button type="button" class="btn btn-sec" data-act="open-reverse">' + ic('undo') + 'Reverse this entry</button>') + '</div>' +
        (panelOpen === 'reverse' ? '<form class="panel-body" id="reverse-form" data-id="' + r.id + '"><div class="alert warn" style="margin-bottom:16px">' + ic('warn') + '<span>This marks #' + r.id + ' as Reversed for good. A reversal can only happen once per entry.</span></div><div class="form-grid">' +
          '<div class="field"><label for="rv-reason">Reason code</label><select class="in" id="rv-reason">' + REASONS.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="rv-note">Note</label><input class="in" id="rv-note" maxlength="120" placeholder="What was wrong?"></div></div>' +
          '<div class="actions" style="margin-top:20px"><button class="btn btn-danger" type="submit">Confirm reversal &amp; sign</button><button type="button" class="btn btn-sec" data-act="close-panel">Cancel</button></div></form>' : '') + '</section>';
    } else if (r.kind === 'Contribution' && r.status === 'Reversed' && !hasCorrection(r.id)) {
      actions = '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Add correction</h2><p class="panel-sub">Links a new row to reversed #' + r.id + ' by recordCorrection(…, reversesId).</p></div>' +
        (panelOpen === 'correct' ? '' : '<button type="button" class="btn btn-gold" data-act="open-correct">' + ic('edit') + 'Record correction</button>') + '</div>' +
        (panelOpen === 'correct' ? '<form class="panel-body" id="correct-form" data-id="' + r.id + '" novalidate><div class="form-grid"><div class="field"><label for="cr-amount">Correct amount (ZAR)</label><div class="amount-wrap"><span>R</span><input class="in" id="cr-amount" inputmode="decimal" placeholder="1000.00" autocomplete="off"></div><span class="err" id="cr-err" hidden></span></div>' +
          '<div class="field"><label for="cr-type">Type</label><select class="in" id="cr-type">' + TYPES.map(function (t) { return '<option' + (t === r.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
          '<div class="field full"><label for="cr-note">Note</label><input class="in" id="cr-note" maxlength="120" placeholder="Source of the corrected figure"></div></div>' +
          '<div class="actions" style="margin-top:20px"><button class="btn btn-gold" type="submit">Sign &amp; record correction</button><button type="button" class="btn btn-sec" data-act="close-panel">Cancel</button></div></form>' : '') + '</section>';
    } else {
      actions = '<div class="alert info">' + ic('info') + '<span>' + (r.kind === 'Reversal' ? 'This row is the reversal marker. It cannot be changed.' : r.kind === 'Correction' ? 'Corrections are final. If this amount is wrong, contact your auditor and record a new entry.' : 'This entry has been reversed and already has a correction.') + '</span></div>';
    }
    return '<div class="page-head"><div><a class="link" href="#contributions">← Contributions</a><h1 class="title" style="margin-top:8px">Entry #' + r.id + '</h1><p class="sub">' + r.kind + ' for ' + r.code + ' · ' + r.type + '</p></div><div>' + statusHtml(r) + '</div></div>' +
      '<div class="split"><section class="panel"><div class="panel-head"><h2 class="panel-title">Record details</h2></div><div class="panel-body"><dl class="dl">' +
      '<div><dt>Amount recorded</dt><dd class="big num">' + amtHtml(r) + '</dd></div><div><dt>Member</dt><dd class="mono">' + r.code + (m && !m.active ? ' <span class="pill">Deactivated</span>' : '') + '</dd></div>' +
      '<div><dt>Recorded at</dt><dd class="num">' + when(r.ts) + '</dd></div><div><dt>Recorded by</dt><dd class="mono">' + shortAddr(ADMIN) + ' (admin)</dd></div>' +
      '<div><dt>Block</dt><dd class="mono">' + (r.block != null ? r.block.toLocaleString('en-GB') : '—') + '</dd></div><div><dt>Related entry</dt><dd>' + (r.relatedId ? '<a class="link mono" href="#contribution-' + r.relatedId + '">#' + r.relatedId + '</a>' : 'None') + '</dd></div>' +
      (r.reason ? '<div><dt>Reason</dt><dd>' + esc(reasonLabel) + '</dd></div>' : '') +
      '<div class="full" style="grid-column:1/-1"><dt>Note</dt><dd>' + esc(r.note) + '</dd></div>' +
      '<div style="grid-column:1/-1"><dt>Note hash</dt><dd class="mono" style="font-size:.8125rem">' + r.noteHash + '</dd></div>' +
      '<div style="grid-column:1/-1"><dt>Transaction</dt><dd>' + txLink(r.tx, r.tx) + '</dd></div></dl></div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Audit chain</h2><p class="panel-sub">Original, reversal and correction in order</p></div></div><div class="panel-body"><ol class="chain">' +
      chain.map(function (x) {
        var cls = x.kind === 'Reversal' ? 'bad' : x.kind === 'Correction' ? 'fix' : (x.status === 'Reversed' ? 'bad' : 'ok');
        var icon = x.kind === 'Reversal' ? 'undo' : x.kind === 'Correction' ? 'edit' : (x.status === 'Reversed' ? 'undo' : 'check');
        var label = x.kind === 'Contribution' ? (x.status === 'Reversed' ? 'Original entry, now Reversed' : 'Original entry, Active') : x.kind === 'Reversal' ? 'Reversal logged' : 'Correction recorded';
        return '<li class="' + (x.id === r.id ? 'cur' : '') + '"><span class="node ' + cls + '">' + ic(icon) + '</span><div><a class="what" href="#contribution-' + x.id + '">#' + x.id + ' · ' + label + '</a><div class="when">' + when(x.ts) + '</div><div class="note">' + esc(x.note) + '</div></div><div class="amt">' + amtHtml(x) + '</div></li>';
      }).join('') + '</ol></div></section></div>' + actions;
  }

  function vContract() {
    return pageHead('Contract & Network', 'Deployment details for this association. One contract per association.') +
      '<div class="split"><section class="panel"><div class="panel-head"><h2 class="panel-title">Deployment</h2></div><div class="panel-body"><dl class="dl">' +
      '<div><dt>Association</dt><dd>Gauteng Demo Taxi Association</dd></div><div><dt>Network</dt><dd>Avalanche Fuji C-Chain (43113)</dd></div>' +
      '<div style="grid-column:1/-1"><dt>Contract address</dt><dd>' + (LIVE ? '<a class="link mono" style="font-size:.8125rem" href="' + EXPLORER + '/address/' + ASSOCIATION_CONFIG.contractAddress + '" target="_blank" rel="noopener noreferrer">' + ASSOCIATION_CONFIG.contractAddress + ' ↗</a>' : '<span class="status s-warn">' + ic('warn') + 'Not deployed</span> <span style="color:var(--text-muted);font-size:.875rem">Running on the local demo ledger. Set contractAddress in js/config.js after deploying TaxiLedger.sol.</span>') + '</dd></div>' +
      '<div style="grid-column:1/-1"><dt>Admin address</dt><dd class="mono" style="font-size:.875rem">' + ADMIN + '</dd></div>' +
      '<div style="grid-column:1/-1"><dt>Association name hash</dt><dd class="mono" style="font-size:.8125rem">' + NAME_HASH + '</dd></div>' +
      '<div><dt>Explorer</dt><dd><a class="link" href="' + EXPLORER + '" target="_blank" rel="noopener noreferrer">testnet.snowtrace.io ↗</a></dd></div><div><dt>Amounts</dt><dd>Integer ZAR cents (uint256)</dd></div></dl></div></section>' +
      '<section class="panel"><div class="panel-head"><h2 class="panel-title">Admin wallet</h2></div><div class="panel-body" style="display:flex;flex-direction:column;gap:14px"><div class="status ' + (connected ? 's-ok' : 's-warn') + '">' + (connected ? ic('check') + 'Connected' : ic('warn') + 'Not connected') + '</div><div class="mono" style="font-size:.8125rem;overflow-wrap:anywhere">' + ADMIN + '</div><p style="margin:0;font-size:.875rem;color:var(--text-secondary)">Only this address can register members and record, reverse or correct entries.</p><button type="button" class="btn btn-sec" data-act="toggle-wallet">' + (connected ? 'Disconnect' : 'Connect admin wallet') + '</button></div></section></div>' +
      '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">What the ledger shows</h2><p class="panel-sub">Use this wording with members and auditors</p></div></div><div class="table-wrap"><table class="disc" style="min-width:560px"><thead><tr><th>It guarantees</th><th>It does not guarantee</th></tr></thead><tbody>' +
      '<tr><td>The admin wallet submitted this record at this time</td><td>That cash was actually received</td></tr><tr><td>History cannot be rewritten, only reversed and corrected</td><td>That the administrator is honest</td></tr><tr><td>Anyone with an entry ID can verify it on the Fuji explorer</td><td>Privacy from the public about who paid what</td></tr></tbody></table></div></section>';
  }

  /* ---------- router ---------- */
  function route() {
    var h = (location.hash || '#dashboard').slice(1) || 'dashboard';
    var detail = /^contribution-(\d+)$/.exec(h);
    var key = detail ? 'contributions' : (NAV.some(function (n) { return n[0] === h; }) ? h : 'dashboard');
    var crumb = detail ? 'Entry #' + detail[1] : NAV.filter(function (n) { return n[0] === key; })[0][1];
    var html = detail ? vDetail(+detail[1]) : { dashboard: vDashboard, members: vMembers, record: vRecord, contributions: vContributions, 'contract-info': vContract }[key]();
    document.getElementById('view').innerHTML = html;
    document.getElementById('crumb').textContent = crumb;
    document.title = crumb + ' · TaxiLedger';
    renderNav(key);
    closeNav();
    window.scrollTo(0, 0);
    if (key === 'record') applyRecordFormDraft();
  }
  function renderNav(key) {
    document.getElementById('nav').innerHTML = NAV.map(function (n) {
      var c = n[0] === 'contributions' ? '<span class="count">' + ledger.length + '</span>' : n[0] === 'members' ? '<span class="count">' + members.length + '</span>' : '';
      return '<a href="#' + n[0] + '" class="' + (n[0] === key ? 'on' : '') + '"' + (n[0] === key ? ' aria-current="page"' : '') + '>' + ic(n[2]) + '<span>' + n[1] + '</span>' + c + '</a>';
    }).join('');
  }
  function renderWallet() {
    var b = document.getElementById('wallet-btn');
    if (!b) return;
    var on = LIVE ? ledgerService.isConnected() : connected;
    var addr = LIVE ? ledgerService.walletAddress : (on ? ADMIN : null);
    b.className = 'btn wallet-btn ' + (on ? 'on' : 'btn-gold');
    if (walletBusy) {
      b.innerHTML = 'Connecting…';
      b.disabled = true;
      b.title = 'Approve the connection in your wallet';
      return;
    }
    b.disabled = false;
    b.innerHTML = on && addr ? '<span class="dot"></span><span class="wallet-label">' + shortAddr(addr) + '</span>' : 'Connect Wallet';
    b.title = on ? 'Disconnect wallet' : 'Connect admin wallet';
  }
  function openNav() { document.getElementById('sidebar').classList.add('open'); document.getElementById('backdrop').classList.add('open'); document.getElementById('menu-btn').setAttribute('aria-expanded', 'true'); }
  function closeNav() { document.getElementById('sidebar').classList.remove('open'); document.getElementById('backdrop').classList.remove('open'); document.getElementById('menu-btn').setAttribute('aria-expanded', 'false'); }

  /* ---------- actions ---------- */
  function parseCents(v) {
    v = String(v).replace(/[\s R,]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
    var c = Math.round(parseFloat(v) * 100);
    return c > 0 && c <= 100000000 ? c : null;
  }
  function showErr(id, msg) { var e = document.getElementById(id); if (!e) return; e.textContent = msg || ''; e.hidden = !msg; }
  function nowTs() { return Math.floor(Date.now() / 1000); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act],[data-seg],#wallet-btn,#menu-btn,#close-btn,#backdrop');
    if (!t) return;
    if (t.id === 'menu-btn') return openNav();
    if (t.id === 'close-btn' || t.id === 'backdrop') return closeNav();
    if (t.id === 'wallet-btn' || t.dataset.act === 'toggle-wallet') {
      if (LIVE) {
        if (ledgerService.isConnected()) {
          ledgerService.disconnectWallet();
          renderWallet();
          route();
          return;
        }
        if (walletBusy) return;
        walletBusy = true;
        renderWallet();
        ledgerService.connectWallet().then(function (addr) {
          toast('ok', 'Wallet connected', 'Signing with ' + shortAddr(addr));
          renderWallet();
          route();
          return ledgerService.refreshFromChain({ deepScan: false }).then(function () {
            syncFromService();
            route();
          }).catch(function () {
            toast('err', 'Ledger read failed', 'Wallet is connected. Use Reload ledger or Scan chain for members.');
          });
        }).catch(function (e) {
          toast('err', 'Wallet', (e && (e.shortMessage || e.message)) || String(e));
        }).finally(function () {
          walletBusy = false;
          renderWallet();
        });
        return;
      }
      connected = !connected;
      renderWallet();
      if (/contract-info/.test(location.hash)) route();
      return;
    }
    if (t.dataset.seg) { filter.type = t.dataset.seg; return route(); }
    var act = t.dataset.act;
    if (act === 'fulfill-request') {
      var reqId = t.dataset.id;
      var req = listPendingRequests().filter(function (x) { return x.id === reqId; })[0];
      if (req) {
        var zarAmt = (req.amountCents / 100).toFixed(2);
        setRecordDraft({
          code: req.memberCode,
          amountZar: zarAmt,
          type: req.type,
          note: req.note,
          requestId: req.id,
        });
        location.hash = '#record';
      }
      return;
    }
    if (act === 'dismiss-request') {
      removePendingRequest(t.dataset.id);
      route();
      return;
    }
    if (act === 'refresh-chain' && LIVE) {
      ledgerService.refreshFromChain({ deepScan: false }).then(function () {
        syncFromService();
        toast('ok', 'Ledger refreshed', 'Contributions and cached members reloaded.');
        route();
      }).catch(function (e) {
        toast('err', 'Refresh failed', (e && e.message) || String(e));
      });
      return;
    }
    if (act === 'deep-scan-members' && LIVE) {
      var pending = toast('', 'Scanning Fuji logs…', 'Searching MemberRegistered events (public RPC).');
      ledgerService.refreshFromChain({ deepScan: true }).then(function () {
        pending.remove();
        syncFromService();
        toast('ok', 'Member scan complete', members.length + ' member(s) on chain.');
        route();
      }).catch(function (e) {
        pending.remove();
        toast('err', 'Scan failed', (e && e.message) || String(e));
      });
      return;
    }
    if (act === 'deactivate') {
      var code = t.dataset.code;
      sign('deactivate ' + code, function () {
        if (LIVE) return ledgerService.deactivateOnChain(code);
        members.filter(function (m) { return m.code === code; })[0].active = false;
        route();
        return '0x' + hex('deact' + code + Date.now(), 64);
      });
    }
    var did = (location.hash.match(/contribution-(\d+)/) || [])[1];
    if (act === 'open-reverse') { panelOpen = 'reverse'; route(); window.scrollTo(0, document.body.scrollHeight); }
    if (act === 'open-correct') { panelOpen = 'correct'; route(); window.scrollTo(0, document.body.scrollHeight); }
    if (act === 'close-panel') { panelOpen = null; route(); }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'f-q') { filter.q = e.target.value; document.getElementById('rows').innerHTML = rowsHtml(); }
    if (e.target.id === 'r-note') {
      var note = e.target.value;
      document.getElementById('r-hash').value = note ? (LIVE ? noteToHash(note) : '0x' + hex('note' + note, 64)) : '0x…';
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'f-status') { filter.status = e.target.value; document.getElementById('rows').innerHTML = rowsHtml(); }
    if (e.target.id === 'f-member') { filter.member = e.target.value; document.getElementById('rows').innerHTML = rowsHtml(); }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (f.id === 'member-form') {
      var code = document.getElementById('m-code').value.trim().toUpperCase(), w = document.getElementById('m-wallet').value.trim(), bad = false;
      showErr('m-code-err'); showErr('m-wallet-err');
      if (!/^[A-Z]{2,4}-\d{2,4}$/.test(code)) { showErr('m-code-err', 'Use a code like JHB-006.'); bad = true; }
      else if (members.some(function (m) { return m.code === code; })) { showErr('m-code-err', code + ' is already registered.'); bad = true; }
      if (w && !/^0x[0-9a-fA-F]{40}$/.test(w)) { showErr('m-wallet-err', 'A wallet address is 0x followed by 40 hex characters.'); bad = true; }
      if (bad) return;
      sign('register ' + code, function () {
        if (LIVE) return ledgerService.registerMemberOnChain(code, w);
        members.push({ code: code, wallet: w, active: true, at: nowTs() });
        route();
        return '0x' + hex('reg' + code + Date.now(), 64);
      });
    }
    if (f.id === 'record-form') {
      var c = parseCents(document.getElementById('r-amount').value);
      showErr('r-amount-err');
      if (c === null) return showErr('r-amount-err', 'Enter an amount above R 0.00 with at most two decimals.');
      var code2 = document.getElementById('r-member').value, type = document.getElementById('r-type').value, note = document.getElementById('r-note').value.trim() || type + ' contribution';
      sign('record ' + zar(c) + ' for ' + code2, function () {
        var pendingId = f.dataset.requestId;
        if (LIVE) {
          return ledgerService.recordContributionOnChain(code2, c, type, note).then(function (tx) {
            syncFromService();
            if (pendingId) removePendingRequest(pendingId);
            var last = ledger.length ? ledger[ledger.length - 1] : null;
            if (last) location.hash = '#contribution-' + last.id;
            return tx;
          });
        }
        if (pendingId) removePendingRequest(pendingId);
        var row = addRow({ code: code2, cents: c, type: type, ts: nowTs(), note: note, status: 'Active', kind: 'Contribution' });
        location.hash = '#contribution-' + row.id;
        return row.tx;
      });
    }
    if (f.id === 'reverse-form') {
      var id = +f.dataset.id, orig = ledger.filter(function (x) { return x.id === id; })[0];
      var reason = document.getElementById('rv-reason').value, rn = document.getElementById('rv-note').value.trim() || 'Reversal of #' + id;
      sign('reverse entry #' + id, function () {
        if (LIVE) {
          return ledgerService.reverseOnChain(id, reason, rn).then(function (tx) {
            panelOpen = 'correct';
            return tx;
          });
        }
        orig.status = 'Reversed'; orig.reason = reason;
        var row = addRow({ code: orig.code, cents: orig.cents, type: orig.type, ts: nowTs(), note: rn, status: 'Reversed', kind: 'Reversal', relatedId: id, reason: reason });
        panelOpen = 'correct';
        route();
        return row.tx;
      });
    }
    if (f.id === 'correct-form') {
      var id2 = +f.dataset.id, orig2 = ledger.filter(function (x) { return x.id === id2; })[0];
      var cc = parseCents(document.getElementById('cr-amount').value);
      showErr('cr-err');
      if (cc === null) return showErr('cr-err', 'Enter an amount above R 0.00 with at most two decimals.');
      var ctype = document.getElementById('cr-type').value, cn = document.getElementById('cr-note').value.trim() || 'Correction of #' + id2;
      sign('record correction for #' + id2, function () {
        if (LIVE) {
          return ledgerService.correctOnChain(orig2.code, cc, ctype, id2, cn).then(function (tx) {
            syncFromService();
            panelOpen = null;
            var row = ledger.filter(function (x) { return x.kind === 'Correction' && x.relatedId === id2; }).pop();
            if (row) location.hash = '#contribution-' + row.id;
            return tx;
          });
        }
        var row = addRow({ code: orig2.code, cents: cc, type: ctype, ts: nowTs(), note: cn, status: 'Active', kind: 'Correction', relatedId: id2 });
        panelOpen = null;
        location.hash = '#contribution-' + row.id;
        route();
        return row.tx;
      });
    }
  });

  window.addEventListener('hashchange', function () { panelOpen = null; route(); });

  function boot() {
    updateModeBanner();
    renderWallet();
    route();
  }

  if (LIVE) {
    ledgerService.init().then(function () {
      syncFromService();
      boot();
    }).catch(function () {
      boot();
      toast('err', 'Ledger read failed', 'Public RPC may be slow. Connect wallet to sign, or try Reload ledger.');
    });
  } else {
    boot();
  }

