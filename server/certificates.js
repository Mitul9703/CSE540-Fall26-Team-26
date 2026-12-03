const { timingSafeEqual } = require("node:crypto");
const { uploadFile } = require("../scripts/lib/pinata");

const MAX_CERTIFICATE_BYTES = 5 * 1024 * 1024;

class CertificateError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "CertificateError";
    this.status = status;
  }
}

function validateCertificate(bytes, filename = "certificate.pdf") {
  const data = Buffer.from(bytes || []);
  if (!/\.pdf$/i.test(filename) || data.length < 5 ||
      data.length > MAX_CERTIFICATE_BYTES || data.subarray(0, 5).toString() !== "%PDF-") {
    throw new CertificateError("Certificate must be a nonempty PDF of at most 5 MiB.");
  }
  return data;
}

async function validateCid(cid) {
  if (typeof cid !== "string" || cid.length > 128 || !/^[a-zA-Z0-9]+$/.test(cid)) {
    throw new CertificateError("Invalid IPFS CID.");
  }
  try {
    const { CID } = await import("multiformats/cid");
    return CID.parse(cid).toString();
  } catch {
    throw new CertificateError("Invalid IPFS CID.");
  }
}

async function uploadCertificate({ bytes, filename }, { jwt = process.env.PINATA_JWT, fetchImpl = fetch } = {}) {
  const data = validateCertificate(bytes, filename);
  try {
    const { cid } = await uploadFile({ bytes: data, filename }, { jwt, fetchImpl });
    return { cid };
  } catch (error) {
    throw new CertificateError(error.message, /PINATA_JWT/.test(error.message) ? 503 : 502);
  }
}

let verifiedFetchPromise;
async function getVerifiedFetch() {
  if (!verifiedFetchPromise) {
    verifiedFetchPromise = import("@helia/verified-fetch").then(({ createVerifiedFetch }) => {
      let gateway = (process.env.PINATA_GATEWAY || "https://gateway.pinata.cloud").trim().replace(/\/+$/, "");
      if (!/^https?:\/\//.test(gateway)) gateway = `https://${gateway}`;
      // Trustless CAR blocks are verified against the requested CID by Helia.
      // Avoid delegated routing, which locks the large-file response stream.
      return createVerifiedFetch({ gateways: [gateway], routers: [] });
    }).catch(error => {
      verifiedFetchPromise = undefined;
      throw error;
    });
  }
  return verifiedFetchPromise;
}

async function stopVerifiedFetch() {
  if (verifiedFetchPromise) {
    const verifiedFetch = await verifiedFetchPromise;
    verifiedFetchPromise = undefined;
    await verifiedFetch.stop();
  }
}

async function retrieveCertificate(cid, { verifiedFetchImpl } = {}) {
  const parsedCid = await validateCid(cid);
  const verifiedFetch = verifiedFetchImpl || await getVerifiedFetch();
  let response;
  try {
    response = await verifiedFetch(`ipfs://${parsedCid}`, { signal: AbortSignal.timeout(30000) });
  } catch {
    throw new CertificateError("Certificate could not be retrieved or verified from IPFS.", 502);
  }
  if (!response.ok) {
    if (response.status === 404 || response.status === 410) {
      throw new CertificateError("Certificate is unavailable on IPFS.", 404);
    }
    throw new CertificateError("IPFS retrieval service failed.", 502);
  }

  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_CERTIFICATE_BYTES) throw new CertificateError("Certificate exceeds 5 MiB.", 413);
      chunks.push(Buffer.from(chunk));
    }
    const bytes = Buffer.concat(chunks);
    validateCertificate(bytes);
    return bytes;
  } catch (error) {
    if (error instanceof CertificateError) throw error;
    throw new CertificateError("Certificate could not be retrieved or verified from IPFS.", 502);
  }
}

async function verifyCertificate({ cid, bytes, filename }, options = {}) {
  const candidate = validateCertificate(bytes, filename);
  const original = await retrieveCertificate(cid, options);
  return { valid: candidate.length === original.length && timingSafeEqual(candidate, original) };
}

module.exports = {
  CertificateError,
  MAX_CERTIFICATE_BYTES,
  validateCertificate,
  validateCid,
  uploadCertificate,
  retrieveCertificate,
  verifyCertificate,
  stopVerifiedFetch,
};
