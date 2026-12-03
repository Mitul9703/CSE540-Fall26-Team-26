// ipfs.js
// ---------------------------------------------------------------------------
// Off-chain certificate storage on IPFS (through Pinata) and the tamper check.
//
// How it fits the design:
//   1. The manufacturer uploads the lab certificate file to IPFS via Pinata.
//   2. IPFS gives back a content identifier (CID). A CID is computed FROM the
//      file's bytes (a SHA-256 based fingerprint), so any change to the file,
//      even one byte, produces a different CID.
//   3. That CID is what goes on-chain as certificateHash in registerBatch.
//   4. To verify later, we take the certificate (downloaded from IPFS, or a copy
//      someone hands us), compute its CID again on our own machine, and compare
//      it with the certificateHash stored on-chain. Equal = untouched.
//
// We recompute the CID locally instead of trusting the gateway, so a dishonest
// or broken gateway cannot fake a match.
//
// CIDs are computed as CIDv1 with raw leaves, the same settings we ask Pinata to
// use (cidVersion: 1), so a local CID and the CID Pinata returns are identical.
//
// Usage (CLI):
//   node scripts/ipfs.js cid <file>                 compute the CID offline
//   node scripts/ipfs.js upload <file>              pin to Pinata, print the CID
//   node scripts/ipfs.js verify <batchId>           download by on-chain CID and check it
//   node scripts/ipfs.js verify <batchId> <file>    check a local copy against the chain
//   node scripts/ipfs.js download <cid> <outFile>   save a certificate from IPFS
//
// Settings from .env: PINATA_JWT (upload only), PINATA_GATEWAY (optional),
// plus RPC_URL / CONTRACT_ADDRESS for verify (see scripts/lib/chain.js).
// ---------------------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const Hash = require("ipfs-only-hash");
require("dotenv").config();

const PINATA_PIN_URL = "https://api.pinata.cloud/pinning/pinFileToIPFS";
const DEFAULT_GATEWAY = "https://gateway.pinata.cloud";

// Same settings Pinata uses when we pass cidVersion: 1.
const CID_OPTIONS = { cidVersion: 1, rawLeaves: true };

/** Compute the IPFS CID of some bytes, fully offline. */
async function computeCid(bytes) {
  return Hash.of(Buffer.from(bytes), CID_OPTIONS);
}

/** Compute the CID of a file on disk. */
async function computeFileCid(filePath) {
  return computeCid(fs.readFileSync(filePath));
}

function gatewayBase() {
  let base = (process.env.PINATA_GATEWAY || DEFAULT_GATEWAY).trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) base = `https://${base}`;
  return base;
}

/**
 * Upload a certificate file to IPFS through Pinata and return its CID.
 * Before uploading we compute the CID ourselves; after uploading we check that
 * Pinata returned the same one, so we know the stored file is exactly ours.
 *
 * @param {string} filePath
 * @param {object} [opts]
 * @param {string} [opts.jwt]      Pinata JWT (defaults to PINATA_JWT)
 * @param {string} [opts.name]     label shown in the Pinata dashboard
 * @param {Function} [opts.fetchFn] injectable fetch (for tests)
 * @returns {Promise<{cid: string, size: number, name: string}>}
 */
async function uploadCertificate(filePath, { jwt, name, fetchFn = fetch } = {}) {
  const token = (jwt || process.env.PINATA_JWT || "").trim();
  if (!token) {
    throw new Error("PINATA_JWT is not set in .env. Create an API key at https://app.pinata.cloud.");
  }
  const bytes = fs.readFileSync(filePath);
  const localCid = await computeCid(bytes);
  const fileName = name || path.basename(filePath);

  const form = new FormData();
  form.append("file", new Blob([bytes]), fileName);
  form.append("pinataMetadata", JSON.stringify({ name: fileName }));
  form.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));

  const res = await fetchFn(PINATA_PIN_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Pinata upload failed (HTTP ${res.status}): ${text}`);
  }
  const body = await res.json();
  const cid = body.IpfsHash;
  if (cid !== localCid) {
    throw new Error(
      `CID mismatch: Pinata returned ${cid} but the file hashes to ${localCid}. ` +
        "Do not register this batch until this is resolved."
    );
  }
  return { cid, size: bytes.length, name: fileName };
}

/** Download a file from IPFS by CID. Returns a Buffer. */
async function downloadByCid(cid, { fetchFn = fetch, gateway = gatewayBase() } = {}) {
  const res = await fetchFn(`${gateway}/ipfs/${cid}`);
  if (!res.ok) throw new Error(`Gateway download failed for ${cid} (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Core tamper check: do these bytes match the CID recorded on-chain?
 * @returns {Promise<{valid: boolean, onChainCid: string, computedCid: string}>}
 */
async function verifyBytes(bytes, onChainCid) {
  const computedCid = await computeCid(bytes);
  return { valid: computedCid === onChainCid, onChainCid, computedCid };
}

/**
 * Verify a batch's certificate against what the contract stores.
 * If filePath is given, check that local copy; otherwise download the file from
 * IPFS using the on-chain CID and check the downloaded bytes.
 *
 * @param {Contract} contract  any PharmaProvenance contract object (read-only is fine)
 * @param {bigint|number} batchId
 * @param {object} [opts]
 * @param {string} [opts.filePath]
 * @param {Function} [opts.fetchFn]
 */
async function verifyBatchCertificate(contract, batchId, { filePath, fetchFn = fetch } = {}) {
  const batch = await contract.getBatch(batchId);
  const onChainCid = batch.certificateHash;
  const bytes = filePath
    ? fs.readFileSync(filePath)
    : await downloadByCid(onChainCid, { fetchFn });
  const result = await verifyBytes(bytes, onChainCid);
  return { ...result, batchId: batch.id, drugName: batch.drugName, source: filePath || "ipfs" };
}

// --------------------------- command line -----------------------------------

const USAGE = `Usage:
  node scripts/ipfs.js cid <file>
  node scripts/ipfs.js upload <file>
  node scripts/ipfs.js verify <batchId> [file]
  node scripts/ipfs.js download <cid> <outFile>`;

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  switch (cmd) {
    case "cid": {
      if (!a) break;
      console.log(await computeFileCid(a));
      return;
    }
    case "upload": {
      if (!a) break;
      const { cid, size } = await uploadCertificate(a);
      console.log(`Uploaded ${path.basename(a)} (${size} bytes)`);
      console.log(`CID: ${cid}`);
      console.log(`View: ${gatewayBase()}/ipfs/${cid}`);
      console.log("Pass this CID as certificateHash in registerBatch.");
      return;
    }
    case "verify": {
      if (!a) break;
      const { getContract } = require("./lib/chain");
      const contract = getContract();
      const r = await verifyBatchCertificate(contract, BigInt(a), { filePath: b });
      console.log(`Batch ${r.batchId} (${r.drugName}), checked ${r.source}`);
      console.log(`On-chain CID: ${r.onChainCid}`);
      console.log(`Computed CID: ${r.computedCid}`);
      console.log(r.valid ? "VALID: certificate matches the on-chain record."
                          : "TAMPERED: certificate does NOT match the on-chain record.");
      process.exitCode = r.valid ? 0 : 2;
      return;
    }
    case "download": {
      if (!a || !b) break;
      const bytes = await downloadByCid(a);
      fs.writeFileSync(b, bytes);
      const ok = (await computeCid(bytes)) === a;
      console.log(`Saved ${bytes.length} bytes to ${b} (${ok ? "CID verified" : "CID MISMATCH"})`);
      return;
    }
  }
  console.log(USAGE);
  process.exitCode = 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error("IPFS error:", err.shortMessage || err.message);
    process.exitCode = 1;
  });
}

module.exports = {
  computeCid,
  computeFileCid,
  uploadCertificate,
  downloadByCid,
  verifyBytes,
  verifyBatchCertificate,
  CID_OPTIONS,
};
