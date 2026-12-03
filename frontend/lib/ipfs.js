// ipfs.js (browser)
// ---------------------------------------------------------------------------
// Certificate helpers for the frontend pages. This is the browser version of
// scripts/ipfs.js: it lets a page show a batch's lab certificate and check that
// the file still matches the fingerprint (CID) stored on-chain.
//
// How the check works: an IPFS CID is computed from the file's bytes, so we
// download the file, compute its CID again here in the browser, and compare it
// with batch.certificateHash. We never trust the gateway's word for it, so a
// broken or dishonest gateway cannot make an edited certificate look valid.
//
// CIDs are CIDv1 with raw leaves, the same settings scripts/ipfs.js and our
// Pinata uploads use (cidVersion: 1), so all three always agree.
//   - Files up to 256 KiB (normal PDF/text certificates) are hashed with the
//     browser's built-in SHA-256. No extra library, works offline.
//   - Larger files are split into IPFS blocks with ipfs-unixfs-importer, loaded
//     from a CDN only when needed.
//
// Typical use on a page:
//   import { getContract } from "./lib/wallet.js";
//   import { verifyBatchCertificate, certificateUrl } from "./lib/ipfs.js";
//   const r = await verifyBatchCertificate(contract, batchId);
//   r.valid  -> true / false,  r.url -> link to open the certificate
// ---------------------------------------------------------------------------

export const DEFAULT_GATEWAY = "https://gateway.pinata.cloud";
const PINATA_PIN_URL = "https://api.pinata.cloud/pinning/pinFileToIPFS";

// One IPFS block. Files up to this size become a single "raw" block.
const BLOCK_SIZE = 262144;
// Same layout settings Pinata / Kubo use for CIDv1 files.
const MAX_CHILDREN_PER_NODE = 174;
// Same CDN wallet.js uses for ethers. Version pinned so results never change.
const IMPORTER_URL = "https://cdn.jsdelivr.net/npm/ipfs-unixfs-importer@17.1.1";

// ---------------------------------------------------------------------------
// CID computation
// ---------------------------------------------------------------------------

// Accepts a File, Blob, ArrayBuffer or Uint8Array and returns a Uint8Array.
async function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (input && typeof input.arrayBuffer === "function") {
    return new Uint8Array(await input.arrayBuffer());
  }
  throw new Error("Expected a File, Blob, ArrayBuffer or Uint8Array.");
}

// RFC 4648 base32, lowercase, no padding (the "b" multibase used by CIDv1).
function base32(bytes) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

// CIDv1, codec raw (0x55), multihash sha2-256 (0x12, 32 bytes).
async function rawBlockCid(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const cidBytes = new Uint8Array(4 + digest.length);
  cidBytes.set([0x01, 0x55, 0x12, 0x20]);
  cidBytes.set(digest, 4);
  return "b" + base32(cidBytes);
}

// Files larger than one block: build the same UnixFS DAG IPFS builds.
async function dagCid(bytes) {
  const [{ importer }, { balanced }, { fixedSize }] = await Promise.all([
    import(`${IMPORTER_URL}/+esm`),
    import(`${IMPORTER_URL}/dist/src/layout/index.js/+esm`),
    import(`${IMPORTER_URL}/dist/src/chunker/index.js/+esm`),
  ]);
  // We only need the root CID, so the "blockstore" just discards the blocks.
  const blockstore = { put: async (cid) => cid };
  let root;
  for await (const entry of importer([{ content: bytes }], blockstore, {
    cidVersion: 1,
    rawLeaves: true,
    reduceSingleLeafToSelf: true,
    chunker: fixedSize({ chunkSize: BLOCK_SIZE }),
    layout: balanced({ maxChildrenPerNode: MAX_CHILDREN_PER_NODE }),
  })) {
    root = entry.cid;
  }
  return root.toString();
}

/**
 * Compute the IPFS CID of a file in the browser.
 * @param {File|Blob|ArrayBuffer|Uint8Array} input
 * @returns {Promise<string>} for example "bafkrei..."
 */
export async function computeCid(input) {
  const bytes = await toBytes(input);
  if (bytes.length === 0) throw new Error("The certificate file is empty.");
  return bytes.length <= BLOCK_SIZE ? rawBlockCid(bytes) : dagCid(bytes);
}

// ---------------------------------------------------------------------------
// Download and verify
// ---------------------------------------------------------------------------

/** Link that opens a certificate through the gateway. */
export function certificateUrl(cid, gateway = DEFAULT_GATEWAY) {
  let base = gateway.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) base = `https://${base}`;
  return `${base}/ipfs/${cid}`;
}

/** Download a certificate from IPFS. Returns its bytes. */
export async function downloadCertificate(cid, { gateway = DEFAULT_GATEWAY, fetchFn = fetch } = {}) {
  const res = await fetchFn(certificateUrl(cid, gateway));
  if (!res.ok) throw new Error(`Could not download the certificate (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Download the certificate stored under `cid` and check it.
 * @returns {Promise<{valid: boolean, onChainCid: string, computedCid: string,
 *                    url: string, bytes: Uint8Array}>}
 *   bytes can be shown to the user, for example with
 *   URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })).
 */
export async function verifyCertificate(cid, { gateway = DEFAULT_GATEWAY, fetchFn = fetch } = {}) {
  const bytes = await downloadCertificate(cid, { gateway, fetchFn });
  const computedCid = await computeCid(bytes);
  return {
    valid: computedCid === cid,
    onChainCid: cid,
    computedCid,
    url: certificateUrl(cid, gateway),
    bytes,
  };
}

/**
 * Check a file the user picked (for example a copy a pharmacy emailed them)
 * against the CID stored on-chain. No download needed.
 * @param {File|Blob|ArrayBuffer|Uint8Array} file
 * @param {string} onChainCid
 */
export async function verifyCertificateFile(file, onChainCid) {
  const computedCid = await computeCid(file);
  return { valid: computedCid === onChainCid, onChainCid, computedCid };
}

/**
 * One call for a batch page: read the batch's certificateHash from the contract,
 * download that certificate and verify it.
 * @param {Contract} contract any PharmaProvenance contract (read-only is fine)
 * @param {number|bigint|string} batchId
 */
export async function verifyBatchCertificate(contract, batchId, opts = {}) {
  const batch = await contract.getBatch(batchId);
  return verifyCertificate(batch.certificateHash, opts);
}

// ---------------------------------------------------------------------------
// Upload (manufacturer page)
// ---------------------------------------------------------------------------

/**
 * Upload a certificate file to IPFS through Pinata and return its CID, ready to
 * pass to registerBatch as certificateHash.
 *
 * Security note: never hard-code a Pinata key in the frontend code, because
 * anyone can read it from the page source. Ask the manufacturer to paste their
 * own key, or upload with `npm run ipfs -- upload <file>` and paste the CID.
 *
 * @param {File} file
 * @param {object} opts
 * @param {string} opts.jwt  Pinata JWT supplied by the user at run time
 * @returns {Promise<{cid: string, size: number, name: string}>}
 */
export async function uploadCertificate(file, { jwt, fetchFn = fetch } = {}) {
  if (!jwt) throw new Error("A Pinata JWT is required to upload.");
  const bytes = await toBytes(file);
  const localCid = await computeCid(bytes);
  const name = file.name || "certificate";

  const form = new FormData();
  form.append("file", new Blob([bytes]), name);
  form.append("pinataMetadata", JSON.stringify({ name }));
  form.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));

  const res = await fetchFn(PINATA_PIN_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt.trim()}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Pinata upload failed (HTTP ${res.status}).`);
  const { IpfsHash } = await res.json();
  if (IpfsHash !== localCid) {
    throw new Error(`CID mismatch: Pinata returned ${IpfsHash}, the file hashes to ${localCid}.`);
  }
  return { cid: IpfsHash, size: bytes.length, name };
}
