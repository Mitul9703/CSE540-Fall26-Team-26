// Shared server-side Pinata V3 upload for the CLI, demo, and certificate API.
// The JWT stays in the Node process; no browser code imports this module.
const { computeCid } = require("./cid");

const PINATA_UPLOAD_URL = "https://uploads.pinata.cloud/v3/files";

async function uploadFile({ bytes, filename }, { jwt = process.env.PINATA_JWT, fetchImpl = fetch } = {}) {
  const token = (jwt || "").trim();
  if (!token) throw new Error("PINATA_JWT is not configured.");

  const data = Buffer.from(bytes);
  const expectedCid = await computeCid(data);
  const form = new FormData();
  form.append("network", "public");
  form.append("file", new File([data], filename, {
    type: /\.pdf$/i.test(filename) ? "application/pdf" : "application/octet-stream",
  }));

  let response;
  try {
    response = await fetchImpl(PINATA_UPLOAD_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error("Pinata upload could not be reached.");
  }
  if (!response.ok) throw new Error(`Pinata upload failed (HTTP ${response.status}).`);

  let cid;
  try {
    cid = (await response.json()).data.cid;
    if (typeof cid !== "string" || !cid) throw new Error("Missing CID");
  } catch {
    throw new Error("Pinata returned an invalid upload response.");
  }
  if (cid !== expectedCid) {
    throw new Error("Pinata CID differs from the uploaded file. Do not register it on-chain.");
  }
  return { cid, size: data.length, name: filename };
}

module.exports = { uploadFile, PINATA_UPLOAD_URL };
