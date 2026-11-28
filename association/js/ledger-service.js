/* Association admin — on-chain ledger + demo fallback */

import { BrowserProvider, Contract, getAddress, ZeroAddress } from 'ethers';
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
  assertMemberReadyForContribution,
  loadRegisteredMembers,
  parseMemberStruct,
} from '../../js/chain-read.js';
import { lookupMemberCode, mapContributionRow, memberRefFromCode, noteToHash, zarStringToCents } from '../../js/encoding.js';
import { loadCodeToRefCache, saveCodeToRefEntry } from '../../js/member-cache.js';
import { explainWriteError } from '../../js/tx-errors.js';
import {
  getEthereumProvider,
  isAssociationAdminAddress,
  requestWalletAccounts,
  switchToFujiNetwork,
} from '../../js/wallet.js';

const WRITE_GAS = 450000n;

function normalizeOptionalWallet(wallet) {
  const w = String(wallet || '').trim();
  if (!w) return ZeroAddress;
  return getAddress(w);
}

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
    const provider = getEthereumProvider();
    if (!provider) {
      throw new Error('No browser wallet found. Open this site in a normal browser tab with MetaMask or Core Wallet enabled.');
    }

    let accounts;
    try {
      accounts = await requestWalletAccounts(provider);
    } catch (err) {
      if (err?.code === 4001 || err?.message?.includes('rejected')) {
        throw new Error('Connection was rejected in the wallet.');
      }
      throw new Error(err?.message || 'Could not connect to the browser wallet.');
    }

    if (!accounts?.length) {
      throw new Error('Wallet connection was not authorized.');
    }

    const selected = accounts[0];
    const read = getReadOnlyContract();
    let isAdmin = isAssociationAdminAddress(selected);
    if (read) {
      try {
        isAdmin = isAdmin || Boolean(await read.isAdmin(selected));
      } catch {
        // keep config-based check
      }
    }
    if (!isAdmin) {
      throw new Error(
        `Account ${selected} is not the association admin. In MetaMask, switch to ${ASSOCIATION_CONFIG.adminAddress}, then click Connect Wallet again.`
      );
    }

    try {
      await switchToFujiNetwork(provider);
    } catch (err) {
      throw new Error(
        (err?.message || 'Could not switch to Avalanche Fuji.') +
          ' Approve Fuji C-Chain (43113) in your wallet, then connect again.'
      );
    }

    this.walletAddress = selected;
    this.attachWalletListeners(provider);
    return this.walletAddress;
  }

  attachWalletListeners(provider = getEthereumProvider()) {
    if (!provider || this._walletListenersAttached || typeof provider.on !== 'function') return;
    this._walletListenersAttached = true;

    provider.on('accountsChanged', (accounts) => {
      if (!accounts?.length) {
        this.disconnectWallet();
        return;
      }
      if (!isAssociationAdminAddress(accounts[0])) {
        this.disconnectWallet();
        return;
      }
      this.walletAddress = accounts[0];
    });

    provider.on('chainChanged', () => {
      if (this.walletAddress) {
        this.disconnectWallet();
      }
    });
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

  async ensureWriteReady() {
    if (!this.walletAddress) {
      throw new Error('Connect the association admin wallet first (Connect Wallet in the header), then submit again.');
    }

    const injected = getEthereumProvider();
    if (!injected) {
      throw new Error('Browser wallet not available. Reload the page with MetaMask or Core Wallet enabled.');
    }

    const chainHex = await injected.request({ method: 'eth_chainId' });
    const chainId = parseInt(chainHex, 16);
    if (chainId !== FUJI_CHAIN.chainId) {
      throw new Error('Switch MetaMask to Avalanche Fuji C-Chain (43113) before submitting.');
    }
    const provider = new BrowserProvider(injected);
    const signer = await provider.getSigner();
    const addr = await signer.getAddress();
    this.walletAddress = addr;

    const read = getReadOnlyContract();
    let isAdmin = false;
    try {
      isAdmin = Boolean(await read.isAdmin(addr));
    } catch {
      isAdmin = addr.toLowerCase() === ASSOCIATION_CONFIG.adminAddress.toLowerCase();
    }
    if (!isAdmin) {
      throw new Error(
        `Wallet ${addr} is not the association admin. Use ${ASSOCIATION_CONFIG.adminAddress} in MetaMask on Fuji.`
      );
    }

    const balance = await provider.getBalance(addr);
    if (balance === 0n) {
      throw new Error('Admin wallet has 0 AVAX on Fuji. Add test AVAX from https://faucet.avax.network/');
    }

    const contract = new Contract(ASSOCIATION_CONFIG.contractAddress, TAXI_LEDGER_ABI, signer);
    return { contract, addr, provider };
  }

  async getSignerContract() {
    const { contract } = await this.ensureWriteReady();
    return contract;
  }

  async registerMemberOnChain(code, wallet) {
    const { contract, addr } = await this.ensureWriteReady();
    const ref = memberRefFromCode(code);
    const walletAddr = normalizeOptionalWallet(wallet);

    const read = getReadOnlyContract();
    const existing = parseMemberStruct(await read.members(ref));
    if (existing.exists) {
      throw new Error(`Member code ${code} is already registered on Fuji.`);
    }

    try {
      await read.registerMember.staticCall(ref, walletAddr, { from: addr });
    } catch (err) {
      throw new Error(
        explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress })
      );
    }

    let receipt;
    try {
      const tx = await contract.registerMember(ref, walletAddr, { gasLimit: WRITE_GAS });
      receipt = await tx.wait();
    } catch (err) {
      throw new Error(
        explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress })
      );
    }

    this.codeToRef[code] = ref;
    saveCodeToRefEntry(code, ref);
    try {
      await this.refreshFromChain({ deepScan: false });
    } catch {
      // tx succeeded; ledger reload can retry manually
    }
    return receipt.hash;
  }

  async recordContributionOnChain(code, cents, typeName, note) {
    const { contract, addr } = await this.ensureWriteReady();
    const ref = this.refForCode(code);
    const typeIdx = TYPE_INDEX[typeName] ?? 0;
    const noteHash = noteToHash(note);
    await assertMemberReadyForContribution(ref, code);
    const read = getReadOnlyContract();
    try {
      await read.recordContribution.staticCall(ref, BigInt(cents), typeIdx, noteHash, { from: addr });
    } catch (err) {
      throw new Error(explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress }));
    }
    let receipt;
    try {
      const tx = await contract.recordContribution(ref, BigInt(cents), typeIdx, noteHash, { gasLimit: WRITE_GAS });
      receipt = await tx.wait();
    } catch (err) {
      throw new Error(explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress }));
    }
    try {
      await this.refreshFromChain({ deepScan: false });
    } catch {}
    return receipt.hash;
  }

  async reverseOnChain(id, reasonCode, note) {
    const { contract, addr } = await this.ensureWriteReady();
    const noteHash = noteToHash(note);
    const read = getReadOnlyContract();
    try {
      await read.reverseContribution.staticCall(Number(id), Number(reasonCode), noteHash, { from: addr });
    } catch (err) {
      throw new Error(explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress }));
    }
    const tx = await contract.reverseContribution(Number(id), Number(reasonCode), noteHash, { gasLimit: WRITE_GAS });
    const receipt = await tx.wait();
    try {
      await this.refreshFromChain({ deepScan: false });
    } catch {}
    return receipt.hash;
  }

  async correctOnChain(code, cents, typeName, reversesId, note) {
    const { contract, addr } = await this.ensureWriteReady();
    const ref = this.refForCode(code);
    const typeIdx = TYPE_INDEX[typeName] ?? 0;
    const noteHash = noteToHash(note);
    await assertMemberReadyForContribution(ref, code);
    const read = getReadOnlyContract();
    try {
      await read.recordCorrection.staticCall(ref, BigInt(cents), typeIdx, noteHash, Number(reversesId), { from: addr });
    } catch (err) {
      throw new Error(explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress }));
    }
    const tx = await contract.recordCorrection(ref, BigInt(cents), typeIdx, noteHash, Number(reversesId), {
      gasLimit: WRITE_GAS,
    });
    const receipt = await tx.wait();
    try {
      await this.refreshFromChain({ deepScan: false });
    } catch {}
    return receipt.hash;
  }

  async deactivateOnChain(code) {
    const { contract, addr } = await this.ensureWriteReady();
    const ref = this.refForCode(code);
    const read = getReadOnlyContract();
    try {
      await read.deactivateMember.staticCall(ref, { from: addr });
    } catch (err) {
      throw new Error(explainWriteError(err, { adminAddress: ASSOCIATION_CONFIG.adminAddress }));
    }
    const tx = await contract.deactivateMember(ref, { gasLimit: WRITE_GAS });
    const receipt = await tx.wait();
    try {
      await this.refreshFromChain({ deepScan: false });
    } catch {}
    return receipt.hash;
  }
}

export const ledgerService = new LedgerService();

export { zarStringToCents };