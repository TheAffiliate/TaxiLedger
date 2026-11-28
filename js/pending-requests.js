/* Off-chain bridge: driver payment requests until admin records on TaxiLedger */

export const PENDING_KEY = 'taxiLedger.pendingRequests';
export const DRAFT_KEY = 'taxiLedger.recordDraft';

export function listPendingRequests() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addPendingRequest(entry) {
  const list = listPendingRequests();
  const row = {
    id: `req-${Date.now()}`,
    createdAt: Math.floor(Date.now() / 1000),
    status: 'pending',
    ...entry,
  };
  list.unshift(row);
  localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(0, 50)));
  return row;
}

export function removePendingRequest(id) {
  const next = listPendingRequests().filter((r) => r.id !== id);
  localStorage.setItem(PENDING_KEY, JSON.stringify(next));
}

export function setRecordDraft(draft) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

export function peekRecordDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function consumeRecordDraft() {
  const draft = peekRecordDraft();
  if (draft) localStorage.removeItem(DRAFT_KEY);
  return draft;
}