/* Association admin — on-chain ledger + demo fallback */

import { BrowserProvider, Contract } from 'ethers';
import {
  ASSOCIATION_CONFIG,
  CONTRIBUTION_TYPES,
  DEMO_DRIVERS,
  FUJI_CHAIN,
  TAXI_LEDGER_ABI,
} from '../../js/config.js';
import {
  isLiveContractConfigured,
  getReadOnlyContract,
  loadRegisteredMembers,
  parseMemberStruct,
} from '../../js/chain-read.js';
import { lookupMemberCode, mapContributionRow, memberRefFromCode, noteToHash, zarStringToCents } from '../../js/encoding.js';
import { loadCodeToRefCache, saveCodeToRefEntry } from '../../js/member-cache.js';

export const TYPE_INDEX = Object.fromEntries(CONTRIBUTION_TYPES.map((t, i) => [t, i]));

function mapRow(c, codeCache) {
  const code = codeCache[c.memberRef] || lookupMemberCode(c.memberRef);
  const m = mapContributionRow(c, code);
  return {
    id: m.id,
    code: m.memberCode,
    cents: m.amountCents,
    type: m.contribType,
    ts: m.recordedAt,
    note: m.note,
    status: m.status,
    kind: m.kind,
    relatedId: m.relatedId || 0,
    reason: m.reasonCode,
    noteHash: m.noteHash,
    tx: m.txHash || '',
    block: m.blockNumber,
    memberRef: m.memberRef,
  };
}

export class LedgerService {
  constructor() {
    this.live = isLiveContractConfigured();
    this.members = [];
    this.ledger = [];
    this.walletAddress = null;
    this.codeToRef = {};
  }

  isLive() {
    return this.live;
  }

  async connectWallet() {
    if (typeof window === 'undefined' || !window.ethereum) {
      throw new Error('No browser wallet found. Open this site in a normal browser tab with MetaMask or Core Wallet enabled.');
    }
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    if (!accounts?.length) {
      throw new Error('Wallet connection was not authorized.');
    }
    const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
    const chainId = parseInt(chainHex, 16);
    if (chainId !== FUJI_CHAIN.chainId) {
      try {
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: FUJI_CHAIN.chainIdHex }],
        });
      } catch (err) {
        if (err?.code === 4902) {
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
    }
    this.walletAddress = accounts[0];
    return this.walletAddress;
  }

  disconnectWallet() {
    this.walletAddress = null;
  }

  isConnected() {
    return Boolean(this.walletAddress);
  }

  async init() {
    this.seedCodeMap();
    if (this.live) {
      await this.refreshFromChain();
    } else {
      this.loadDemoSeed();
    }
  }

  seedCodeMap() {
    this.codeToRef = {
      ...(ASSOCIATION_CONFIG.knownMemberCodes || {}),
      ...loadCodeToRefCache(),
    };
    for (const d of DEMO_DRIVERS) {
      this.codeToRef[d.code] = d.memberRef;
    }
  }

  refForCode(code) {
    return this.codeToRef[code] || memberRefFromCode(code);
  }

  async refreshFromChain(options = {}) {
    const contract = getReadOnlyContract();
    if (!contract) {
      this.members = [];
      this.ledger = [];
      return { members: this.members, ledger: this.ledger };
    }
    const codeCache = { ...Object.fromEntries(Object.entries(this.codeToRef).map(([k, v]) => [v, k])) };

    const knownRefs = Object.values(this.codeToRef);
    const memberList = await loadRegisteredMembers(contract, knownRefs, {
      deepScan: Boolean(options.deepScan),
    });

    for (const m of memberList) {
      codeCache[m.memberRef] = m.code;
      if (!this.codeToRef[m.code]) this.codeToRef[m.code] = m.memberRef;
    }

    for (const [code, ref] of Object.entries(this.codeToRef)) {
      if (memberList.some((m) => m.memberRef === ref)) continue;
      try {
        const parsed = parseMemberStruct(await contract.members(ref));
        if (parsed.exists) {
          memberList.push({
            code,
            wallet: parsed.wallet,
            active: parsed.active,
            at: parsed.registeredAt,
            memberRef: ref,
          });
          codeCache[ref] = code;
        }
      } catch {
        // skip
      }
    }

    this.members = memberList.sort((a, b) => a.code.localeCompare(b.code));

    const count = Number(await contract.nextContributionId()) - 1;
    const rows = [];
    for (let id = 1; id <= count; id += 1) {
      const c = await contract.getContribution(id);
      rows.push(mapRow(c, codeCache));
    }
    this.ledger = rows;
    return { members: this.members, ledger: this.ledger };
  }

  loadDemoSeed() {
    this.members = DEMO_DRIVERS.map((d) => ({
      code: d.code,
      wallet: d.wallet,
      active: d.active,
      at: d.registeredAt,
      memberRef: d.memberRef,
    }));
    // Demo ledger stays in app.js for offline — service empty; app keeps internal demo
    this.ledger = [];
  }

  async getSignerContract() {
    if (!this.walletAddress) await this.connectWallet();
    const provider = new BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    return new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, signer);
  }

  async registerMemberOnChain(code, wallet) {
    const contract = await this.getSignerContract();
    const ref = memberRefFromCode(code);
    const tx = await contract.registerMember(ref, wallet || '0x0000000000000000000000000000000000000000');
    const receipt = await tx.wait();
    this.codeToRef[code] = ref;
    saveCodeToRefEntry(code, ref);
    await this.refreshFromChain();
    return receipt.hash;
  }

  async recordContributionOnChain(code, cents, typeName, note) {
    const contract = await this.getSignerContract();
    const ref = this.refForCode(code);
    const typeIdx = TYPE_INDEX[typeName] ?? 0;
    const tx = await contract.recordContribution(ref, BigInt(cents), typeIdx, noteToHash(note));
    const receipt = await tx.wait();
    await this.refreshFromChain();
    return receipt.hash;
  }

  async reverseOnChain(id, reasonCode, note) {
    const contract = await this.getSignerContract();
    const tx = await contract.reverseContribution(Number(id), Number(reasonCode), noteToHash(note));
    const receipt = await tx.wait();
    await this.refreshFromChain();
    return receipt.hash;
  }

  async correctOnChain(code, cents, typeName, reversesId, note) {
    const contract = await this.getSignerContract();
    const ref = this.refForCode(code);
    const typeIdx = TYPE_INDEX[typeName] ?? 0;
    const tx = await contract.recordCorrection(ref, BigInt(cents), typeIdx, noteToHash(note), Number(reversesId));
    const receipt = await tx.wait();
    await this.refreshFromChain();
    return receipt.hash;
  }

  async deactivateOnChain(code) {
    const contract = await this.getSignerContract();
    const ref = this.refForCode(code);
    const tx = await contract.deactivateMember(ref);
    const receipt = await tx.wait();
    await this.refreshFromChain();
    return receipt.hash;
  }
}

export const ledgerService = new LedgerService();

export { zarStringToCents };