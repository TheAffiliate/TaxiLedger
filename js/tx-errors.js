/* Map contract / wallet errors to operator-friendly text */

const HINTS = [
  { match: /OnlyAdmin|not the association admin|not the contract admin/i, text: 'Only the association admin wallet can register members. In MetaMask, select account ' },
  { match: /MemberAlreadyExists|already registered/i, text: 'This member code is already on the ledger. Pick a new code or open Members to view existing refs.' },
  { match: /insufficient funds|gas required exceeds/i, text: 'This wallet needs Fuji AVAX for gas. Fund it from https://faucet.avax.network/' },
  { match: /user rejected|User denied|4001/i, text: 'Transaction was cancelled in the wallet.' },
  { match: /network|chain|4902|43113/i, text: 'Switch MetaMask to Avalanche Fuji C-Chain (chain id 43113).' },
];

export function explainWriteError(err, context = {}) {
  const parts = [];
  const raw = [err?.shortMessage, err?.reason, err?.message, err?.data?.message]
    .filter(Boolean)
    .join(' ');

  for (const h of HINTS) {
    if (h.match.test(raw)) {
      parts.push(h.text + (context.adminAddress ? context.adminAddress : ''));
      break;
    }
  }

  if (!parts.length && raw.includes('Internal JSON-RPC error')) {
    parts.push(
      'MetaMask could not submit this transaction (often: wrong account, wrong network, out of gas, or the contract reverted). Check you are on Fuji with the admin account that deployed the contract.'
    );
  }

  if (parts.length) return parts.join(' ');
  return raw || 'Transaction failed.';
}