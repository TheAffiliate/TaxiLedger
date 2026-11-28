/* Persist member refs registered in this browser (complements knownMemberCodes). */

const CODE_TO_REF_KEY = 'taxiLedger.codeToRef';

export function loadCodeToRefCache() {
  try {
    const raw = localStorage.getItem(CODE_TO_REF_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCodeToRefEntry(code, ref) {
  const map = loadCodeToRefCache();
  map[String(code).trim().toUpperCase()] = ref;
  try {
    localStorage.setItem(CODE_TO_REF_KEY, JSON.stringify(map));
  } catch {
    // quota / private mode
  }
}