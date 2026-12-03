// oracle.js
// ---------------------------------------------------------------------------
// Simulated temperature oracle (an IoT cold-chain sensor stand-in).
//
// While a batch is in transit, this script sends a temperature reading to the
// contract on a timer by calling recordTemperature(id, temperatureCelsius).
// Most readings are inside the safe 2 to 8 C range. For the demo you can inject
// an out-of-range reading (for example 15 C), which makes the contract
// permanently flag the batch (coldChainBreached = true) and emit the
// ColdChainBreached event.
//
// Important: recordTemperature can only be called by the batch's CURRENT OWNER,
// so ORACLE_PRIVATE_KEY must belong to that wallet (normally the distributor
// while the batch is Shipped). The script checks this before it starts so you
// get a clear message instead of a reverted transaction.
//
// Usage:
//   node scripts/oracle.js --batch 1
//   node scripts/oracle.js --batch 1 --readings 8 --interval 5 --breach-at 5 --breach-temp 15
//
// Options:
//   --batch <id>         batch ID to monitor (required)
//   --readings <n>       how many readings to send (default 10, 0 = run until Ctrl+C)
//   --interval <sec>     seconds between readings (default 5)
//   --breach-at <n>      make reading number n (1-based) an out-of-range reading
//   --breach-temp <C>    temperature used for the injected breach (default 15)
//   --any-status         also allow batches that are not in the Shipped stage
//
// Chain, contract and wallet come from .env (RPC_URL, CONTRACT_ADDRESS,
// ORACLE_PRIVATE_KEY). See scripts/lib/chain.js.
// ---------------------------------------------------------------------------

const { STATUS } = require("./lib/chain");

// The safe range, matching MIN_TEMP_C / MAX_TEMP_C in the contract.
const MIN_TEMP_C = 2;
const MAX_TEMP_C = 8;
const SHIPPED = 1;

// A normal reading from a working refrigerated truck: a whole number from 3 to 7 C.
// We stay one degree inside the limits so normal noise never causes a false breach.
// The contract stores whole degrees (int256), so readings are integers.
function normalReading(random = Math.random) {
  return 3 + Math.floor(random() * 5);
}

function isOutOfRange(tempC) {
  return tempC < MIN_TEMP_C || tempC > MAX_TEMP_C;
}

/**
 * Check, before sending anything, that this wallet is allowed to record
 * temperatures for the batch. Throws an Error with a readable message if not.
 * Returns the batch record.
 */
async function preflight(contract, batchId, { anyStatus = false } = {}) {
  let batch;
  try {
    batch = await contract.getBatch(batchId);
  } catch (err) {
    throw new Error(`Batch ${batchId} does not exist on this contract.`);
  }

  const signerAddress = await contract.runner.getAddress();
  if (batch.currentOwner.toLowerCase() !== signerAddress.toLowerCase()) {
    throw new Error(
      `This wallet (${signerAddress}) is not the current owner of batch ${batchId}. ` +
        `The current owner is ${batch.currentOwner}. Run the oracle from that wallet.`
    );
  }

  if (!anyStatus && Number(batch.status) !== SHIPPED) {
    throw new Error(
      `Batch ${batchId} is "${STATUS[Number(batch.status)]}", not "Shipped". ` +
        `The sensor only reports while the batch is in transit. ` +
        `Use --any-status to override.`
    );
  }
  return batch;
}

/**
 * Send one reading to the chain and wait for it to be mined.
 * Returns { tempC, txHash, breachEvent } where breachEvent is true when the
 * contract emitted ColdChainBreached for this reading.
 */
async function sendReading(contract, batchId, tempC) {
  const tx = await contract.recordTemperature(batchId, tempC);
  const receipt = await tx.wait();
  const breachEvent = receipt.logs.some((log) => {
    try {
      return contract.interface.parseLog(log)?.name === "ColdChainBreached";
    } catch {
      return false;
    }
  });
  return { tempC, txHash: receipt.hash, breachEvent };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run the simulated sensor.
 * @param {object} opts
 * @param {Contract} opts.contract   contract connected to the current owner's wallet
 * @param {number}   opts.batchId
 * @param {number}   [opts.readings=10]   0 means keep going until stopped
 * @param {number}   [opts.intervalMs=5000]
 * @param {number}   [opts.breachAt]      1-based index of the injected breach reading
 * @param {number}   [opts.breachTemp=15]
 * @param {boolean}  [opts.anyStatus=false]
 * @param {Function} [opts.random]        injectable random source (for tests)
 * @param {Function} [opts.log]           where to print progress
 * @param {Function} [opts.shouldStop]    return true to stop early (Ctrl+C)
 * @returns {Promise<Array>} the list of sent readings
 */
async function runOracle({
  contract,
  batchId,
  readings = 10,
  intervalMs = 5000,
  breachAt,
  breachTemp = 15,
  anyStatus = false,
  random = Math.random,
  log = console.log,
  shouldStop = () => false,
}) {
  const batch = await preflight(contract, batchId, { anyStatus });
  log(
    `Monitoring batch ${batchId} (${batch.drugName}), safe range ${MIN_TEMP_C}-${MAX_TEMP_C} C.` +
      (batch.coldChainBreached ? " Note: this batch is already flagged as breached." : "")
  );

  const sent = [];
  for (let i = 1; readings === 0 || i <= readings; i++) {
    if (shouldStop()) break;

    const tempC = i === breachAt ? Math.round(breachTemp) : normalReading(random);
    const result = await sendReading(contract, batchId, tempC);
    sent.push(result);

    const tag = result.breachEvent
      ? "BREACH -> batch flagged on-chain"
      : isOutOfRange(tempC)
        ? "out of range"
        : "ok";
    log(`[${new Date().toISOString()}] reading ${i}: ${tempC} C  ${tag}  tx ${result.txHash}`);

    const last = readings !== 0 && i === readings;
    if (!last && !shouldStop()) await sleep(intervalMs);
  }

  const after = await contract.getBatch(batchId);
  log(
    `Done. ${sent.length} reading(s) sent. coldChainBreached = ${after.coldChainBreached}`
  );
  return sent;
}

// --------------------------- command line -----------------------------------

function parseArgs(argv) {
  const args = { readings: 10, interval: 5, breachTemp: 15, anyStatus: false };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${key}`);
      return v;
    };
    switch (key) {
      case "--batch": args.batch = next(); break;
      case "--readings": args.readings = Number(next()); break;
      case "--interval": args.interval = Number(next()); break;
      case "--breach-at": args.breachAt = Number(next()); break;
      case "--breach-temp": args.breachTemp = Number(next()); break;
      case "--any-status": args.anyStatus = true; break;
      case "-h":
      case "--help": args.help = true; break;
      default: throw new Error(`Unknown option: ${key}`);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.batch) {
    console.log(
      "Usage: node scripts/oracle.js --batch <id> [--readings 10] [--interval 5] " +
        "[--breach-at N] [--breach-temp 15] [--any-status]"
    );
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  for (const [name, value] of Object.entries({
    readings: args.readings,
    interval: args.interval,
    breachTemp: args.breachTemp,
  })) {
    if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid --${name}: ${value}`);
  }

  const { getContract } = require("./lib/chain");
  const contract = getContract({ needSigner: true });

  let stop = false;
  process.on("SIGINT", () => {
    console.log("\nStopping after the current reading...");
    stop = true;
  });

  await runOracle({
    contract,
    batchId: BigInt(args.batch),
    readings: args.readings,
    intervalMs: args.interval * 1000,
    breachAt: args.breachAt,
    breachTemp: args.breachTemp,
    anyStatus: args.anyStatus,
    shouldStop: () => stop,
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Oracle error:", err.shortMessage || err.message);
    process.exitCode = 1;
  });
}

module.exports = { runOracle, preflight, sendReading, normalReading, isOutOfRange, parseArgs };
