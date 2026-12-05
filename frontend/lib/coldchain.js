// coldchain.js (browser)
// ---------------------------------------------------------------------------
// Reads the cold-chain alerts the temperature oracle left on-chain, so a batch
// page can show them ("15 C at 10:04 on Dec 3").
//
// What is on-chain: the contract keeps a single flag, batch.coldChainBreached,
// and emits a ColdChainBreached(id, temperature) event for every out-of-range
// reading. In-range readings are accepted but not logged, so the alerts below
// are the complete list of breaches, not a full temperature chart.
//
// Events are read with eth_getLogs, which free RPC tiers restrict in different
// ways: some cap the block range, some rate-limit bursts of requests. This
// module therefore queries in windows, spaces the requests out, retries on
// rate-limit errors with backoff (instead of hammering), and only splits a
// window when the RPC specifically complains the range is too large.
//
// Typical use:
//   import { getColdChainAlerts } from "./lib/coldchain.js";
//   const alerts = await getColdChainAlerts(contract, batchId, { fromBlock });
//   // [{ temperature: 15, timestamp: Date|null, blockNumber, txHash }, ...]
// ---------------------------------------------------------------------------

const LOG_WINDOW = 9000;        // blocks per query (under common 10k caps)
const MAX_RETRIES = 4;          // retries on a rate-limit error
const PACE_MS = 250;            // small delay between windows to avoid bursts

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Deployment blocks we already know, by contract address (lowercase).
export const KNOWN_DEPLOY_BLOCKS = {
  "0xe1cd4eac091fa830dc6f3afdbc0c33468bbe9583": 12253747,
};

export async function findDeploymentBlock(provider, address) {
  const codeAt = async (block) => {
    try {
      return await provider.getCode(address, block);
    } catch (err) {
      throw new Error(
        "This RPC endpoint cannot look up old blocks, so the contract's deployment " +
          "block could not be found. Pass { fromBlock } to getColdChainAlerts. " +
          `(${err.shortMessage || err.message})`
      );
    }
  };
  let hi = await provider.getBlockNumber();
  if ((await codeAt(hi)) === "0x") throw new Error(`No contract found at ${address} on this network.`);
  let lo = 0;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await codeAt(mid)) === "0x") lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

async function startBlock(provider, address, fromBlock) {
  if (fromBlock !== undefined && fromBlock !== null) return Number(fromBlock);
  const known = KNOWN_DEPLOY_BLOCKS[address.toLowerCase()];
  if (known !== undefined) return known;
  return findDeploymentBlock(provider, address);
}

// Pull a readable string out of an ethers/JSON-RPC error for classification.
function errText(err) {
  let s = (err && (err.message || "")) + " " + (err && (err.code || ""));
  try { s += " " + JSON.stringify(err?.value ?? err?.error ?? err?.info ?? ""); } catch { /* ignore */ }
  return s;
}
function isRateLimit(err) {
  // -32005 / "Too Many Requests" is a rate limit. A batched rate-limit reply
  // surfaces as BAD_DATA in ethers, so treat that as retryable here too.
  return /too many requests|-32005|rate.?limit|\b429\b/i.test(errText(err)) || err?.code === "BAD_DATA";
}
function isRangeTooLarge(err) {
  return /block range|more than .* results|query returned|limited to|exceed|too large|10 block/i.test(errText(err));
}

// Query one window. Retry on rate-limits with backoff; split only when the RPC
// says the range itself is too large; otherwise surface the error.
async function queryWindow(contract, filter, from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await contract.queryFilter(filter, from, to);
    } catch (err) {
      if (isRateLimit(err) && attempt < MAX_RETRIES) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      if (isRangeTooLarge(err) && to - from > 20) {
        const mid = Math.floor((from + to) / 2);
        const left = await queryWindow(contract, filter, from, mid);
        await sleep(PACE_MS);
        const right = await queryWindow(contract, filter, mid + 1, to);
        return [...left, ...right];
      }
      throw err;
    }
  }
}

/**
 * List every cold-chain breach recorded for a batch, oldest first.
 * @param {Contract} contract a PharmaProvenance contract (read-only is fine)
 * @param {number|bigint|string} batchId
 * @param {object} [opts]
 * @param {number} [opts.fromBlock] first block to search
 * @returns {Promise<Array<{temperature:number, timestamp:Date|null,
 *                          blockNumber:number, txHash:string}>>}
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
    events.push(...(await queryWindow(contract, filter, from, to)));
    if (to < latest) await sleep(PACE_MS);
  }

  // Timestamps are a nice-to-have: if the block lookup is rate-limited, keep the
  // reading but leave its time null rather than failing the whole list.
  const times = new Map();
  for (const ev of events) {
    if (!times.has(ev.blockNumber)) {
      try {
        const block = await provider.getBlock(ev.blockNumber);
        times.set(ev.blockNumber, new Date(Number(block.timestamp) * 1000));
      } catch {
        times.set(ev.blockNumber, null);
      }
      await sleep(PACE_MS);
    }
  }

  return events.map((ev) => ({
    temperature: Number(ev.args.temperature),
    timestamp: times.get(ev.blockNumber),
    blockNumber: ev.blockNumber,
    txHash: ev.transactionHash,
  }));
}
