// coldchain.js (browser)
// ---------------------------------------------------------------------------
// Reads the cold-chain alerts the temperature oracle left on-chain, so a batch
// page can show them ("15 C at 10:04 on Dec 3, tx 0x...").
//
// What is on-chain: the contract keeps a single flag, batch.coldChainBreached,
// and emits a ColdChainBreached(id, temperature) event for every out-of-range
// reading. In-range readings are accepted but not logged (this keeps the gas
// cost of each reading low), so the alerts below are the complete list of
// breaches, not a full temperature chart.
//
// Where the search starts: events can only be searched block range by block
// range, so we start at the block the contract was deployed in. For the shared
// Sepolia contract that block is known (KNOWN_DEPLOY_BLOCKS below). For any other
// deployment, pass { fromBlock }, or the module looks it up (archive node needed).
//
// Typical use:
//   import { getColdChainAlerts } from "./lib/coldchain.js";
//   const alerts = await getColdChainAlerts(contract, batchId);
//   // [{ temperature: 15, timestamp: Date, blockNumber, txHash }, ...]
// ---------------------------------------------------------------------------

// Public RPC providers often refuse log queries over very large block ranges,
// so we query in windows of this many blocks.
const LOG_WINDOW = 10000;

// Deployment blocks we already know, by contract address (lowercase).
// 12253747 = block of the shared Sepolia deployment (checked on Sepolia Etherscan).
export const KNOWN_DEPLOY_BLOCKS = {
  "0xe1cd4eac091fa830dc6f3afdbc0c33468bbe9583": 12253747,
};

/**
 * Find the block a contract was deployed in by binary search on eth_getCode.
 * Fallback only: it needs a node that can answer questions about old blocks
 * (an "archive" node). Many free public RPC endpoints cannot, and then this
 * throws instead of guessing, so alerts are never silently missed.
 */
export async function findDeploymentBlock(provider, address) {
  const codeAt = async (block) => {
    try {
      return await provider.getCode(address, block);
    } catch (err) {
      throw new Error(
        "This RPC endpoint cannot look up old blocks, so the contract's deployment " +
          "block could not be found. Pass " +
          `{ fromBlock } to getColdChainAlerts. (${err.shortMessage || err.message})`
      );
    }
  };

  let hi = await provider.getBlockNumber();
  if ((await codeAt(hi)) === "0x") {
    throw new Error(`No contract found at ${address} on this network.`);
  }
  let lo = 0;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await codeAt(mid)) === "0x") lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Pick the first block to search from.
async function startBlock(provider, address, fromBlock) {
  if (fromBlock !== undefined && fromBlock !== null) return Number(fromBlock);
  const known = KNOWN_DEPLOY_BLOCKS[address.toLowerCase()];
  if (known !== undefined) return known;
  return findDeploymentBlock(provider, address);
}

// Query one block range, but if the RPC rejects it (many free endpoints cap how
// many blocks a single eth_getLogs may span), split the range in half and try
// each side. This way the breach history loads on range-limited public RPCs
// without needing a paid endpoint. If even a single block fails, the error is
// surfaced (the endpoint truly does not support log queries).
async function queryRange(contract, filter, from, to) {
  try {
    return await contract.queryFilter(filter, from, to);
  } catch (err) {
    // Stop splitting once the range is already small: if a ~500-block query
    // still fails, the problem is not the range, so surface it instead of
    // fanning out into thousands of failing calls.
    if (to - from <= 500) throw err;
    const mid = Math.floor((from + to) / 2);
    const left = await queryRange(contract, filter, from, mid);
    const right = await queryRange(contract, filter, mid + 1, to);
    return [...left, ...right];
  }
}

/**
 * List every cold-chain breach recorded for a batch, oldest first.
 * @param {Contract} contract a PharmaProvenance contract (read-only is fine)
 * @param {number|bigint|string} batchId
 * @param {object} [opts]
 * @param {number} [opts.fromBlock] first block to search (see the note above)
 * @returns {Promise<Array<{temperature: number, timestamp: Date,
 *                          blockNumber: number, txHash: string}>>}
 */
export async function getColdChainAlerts(contract, batchId, { fromBlock } = {}) {
  const provider = contract.runner?.provider ?? contract.runner;
  const address = await contract.getAddress();
  const start = await startBlock(provider, address, fromBlock);
  const latest = await provider.getBlockNumber();
  const filter = contract.filters.ColdChainBreached(batchId);

  const events = [];
  for (let from = start; from <= latest; from += LOG_WINDOW) {
    const to = Math.min(from + LOG_WINDOW - 1, latest);
    events.push(...(await queryRange(contract, filter, from, to)));
  }

  // Look up each block's time once.
  const times = new Map();
  for (const ev of events) {
    if (!times.has(ev.blockNumber)) {
      const block = await provider.getBlock(ev.blockNumber);
      times.set(ev.blockNumber, new Date(Number(block.timestamp) * 1000));
    }
  }

  return events.map((ev) => ({
    temperature: Number(ev.args.temperature),
    timestamp: times.get(ev.blockNumber),
    blockNumber: ev.blockNumber,
    txHash: ev.transactionHash,
  }));
}
