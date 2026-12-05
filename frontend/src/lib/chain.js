// chain.js
// ---------------------------------------------------------------------------
// Small helpers the React app uses to read the contract. Writes go through the
// wallet (see WalletContext), but reads can use a public Sepolia RPC so the app
// (and the public verify page) work even before anyone connects MetaMask.
// ---------------------------------------------------------------------------

import { ethers } from "ethers";
import ABI from "../../lib/PharmaProvenanceABI.json";
import deployed from "../../lib/deployed-address.json";

export const CONTRACT_ADDRESS = deployed.address;
export const NETWORK = deployed.network;

// Public read-only RPC for Sepolia. Used for reads and for the no-wallet verify
// page. You can override it with VITE_SEPOLIA_RPC in a .env file if you prefer
// your own endpoint.
export const READ_RPC =
  import.meta.env.VITE_SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com";

export const STATUS = ["Created", "Shipped", "Received", "Dispensed"];

// A read-only contract backed by the public RPC. Good for all view calls.
export function getReadContract() {
  // batchMaxCount: 1 turns off JSON-RPC request batching. Batching trips some
  // free RPC tiers (the whole batch gets rate-limited at once and ethers reports
  // it as BAD_DATA), so we send one request at a time.
  const provider = new ethers.JsonRpcProvider(READ_RPC, undefined, { batchMaxCount: 1 });
  return new ethers.Contract(CONTRACT_ADDRESS, ABI, provider);
}

// Build a contract from any signer or provider (used for writes once connected).
export function getContractWith(signerOrProvider) {
  return new ethers.Contract(CONTRACT_ADDRESS, ABI, signerOrProvider);
}

// Turn the raw struct the contract returns into a plain, display-friendly object.
export function normalizeBatch(raw) {
  return {
    id: Number(raw.id),
    drugName: raw.drugName,
    currentOwner: raw.currentOwner,
    status: STATUS[Number(raw.status)] || "Unknown",
    statusIndex: Number(raw.status),
    certified: raw.certified,
    coldChainBreached: raw.coldChainBreached,
    certificateHash: raw.certificateHash,
    exists: raw.exists,
  };
}

// Read one batch by id. Returns null if it does not exist.
export async function readBatch(contract, id) {
  try {
    const raw = await contract.getBatch(id);
    return normalizeBatch(raw);
  } catch {
    return null;
  }
}

// Read every batch, newest id first.
export async function readAllBatches(contract) {
  const ids = await contract.getAllBatchIds();
  const list = [];
  for (const id of ids) {
    const b = await readBatch(contract, id);
    if (b) list.push(b);
  }
  return list.sort((a, b) => b.id - a.id);
}

// Short 0x1234…abcd form for display.
export function shortAddr(addr) {
  if (!addr || addr.length < 10) return addr || "";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

// Turn a contract-call error into a short, human sentence.
export function friendlyError(err) {
  const msg = err?.reason || err?.shortMessage || err?.info?.error?.message || err?.message || String(err);
  if (/user rejected/i.test(msg)) return "You rejected the request in MetaMask.";
  if (/insufficient funds/i.test(msg)) return "This wallet does not have enough Sepolia ETH for gas.";
  // Contract require() messages come through fairly clean already.
  return msg.replace(/^execution reverted:?\s*/i, "").slice(0, 200);
}
