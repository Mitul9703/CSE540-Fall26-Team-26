const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const {
  uploadCertificate,
  retrieveCertificate,
  verifyCertificate,
  validateCertificate,
  validateCid,
} = require("../server/certificates");
const { createServer } = require("../server/certificate-api");
const { syntheticPdf } = require("./fixture");

const pdf = syntheticPdf();
const { computeCid } = require("../scripts/ipfs");
let cid;
test.before(async () => { cid = await computeCid(pdf); });
const file = { bytes: pdf, filename: "lab.pdf" };

test("mocked Pinata upload returns its CID and sends public multipart data", async () => {
  let called = false;
  const result = await uploadCertificate(file, {
    jwt: "test-only",
    fetchImpl: async (url, options) => {
      called = true;
      assert.equal(url, "https://uploads.pinata.cloud/v3/files");
      assert.equal(options.body.get("network"), "public");
      assert.equal(options.body.get("file").name, "lab.pdf");
      assert.equal(options.headers.Authorization, "Bearer test-only");
      return Response.json({ data: { cid } });
    },
  });
  assert.equal(called, true);
  assert.deepEqual(result, { cid });
});

test("verified retrieval returns the PDF and rejects a modified copy", async () => {
  const options = { verifiedFetchImpl: async url => {
    assert.equal(url, `ipfs://${cid}`);
    return new Response(pdf);
  } };
  assert.deepEqual(await retrieveCertificate(cid, options), pdf);
  assert.deepEqual(await verifyCertificate({ cid, ...file }, options), { valid: true });
  assert.deepEqual(await verifyCertificate({ cid, bytes: syntheticPdf("Modified synthetic certificate"), filename: "lab.pdf" }, options), { valid: false });
});

test("invalid files, CIDs, credentials, and upstream failures are rejected", async () => {
  assert.throws(() => validateCertificate(Buffer.from("not a PDF"), "lab.pdf"));
  assert.throws(() => validateCertificate(pdf, "lab.txt"));
  await assert.rejects(validateCid("../bad"), /Invalid IPFS CID/);
  await assert.rejects(uploadCertificate(file, { jwt: "" }), /PINATA_JWT/);
  await assert.rejects(uploadCertificate(file, { jwt: "test", fetchImpl: async () => { throw Error("offline"); } }), /could not be reached/);
  await assert.rejects(uploadCertificate(file, { jwt: "test", fetchImpl: async () => new Response("failure", { status: 503 }) }), /HTTP 503/);
  await assert.rejects(uploadCertificate(file, { jwt: "test", fetchImpl: async () => Response.json({ data: {} }) }), /invalid upload response/);
  await assert.rejects(retrieveCertificate(cid, { verifiedFetchImpl: async () => new Response("missing", { status: 404 }) }), /unavailable/);
  await assert.rejects(retrieveCertificate(cid, { verifiedFetchImpl: async () => { throw Error("offline"); } }), /could not be retrieved/);
});

test("retrieval distinguishes missing content from upstream HTTP failures", async () => {
  for (const upstreamStatus of [404, 410]) {
    await assert.rejects(
      retrieveCertificate(cid, { verifiedFetchImpl: async () => new Response(null, { status: upstreamStatus }) }),
      error => error.status === 404 && /unavailable/.test(error.message)
    );
  }
  await assert.rejects(
    retrieveCertificate(cid, { verifiedFetchImpl: async () => new Response(null, { status: 503 }) }),
    error => error.status === 502 && /service failed/.test(error.message)
  );
});

test("HTTP endpoints accept uploads, return PDFs, and report verification", async () => {
  const server = createServer({
    uploadCertificate: async () => ({ cid }),
    retrieveCertificate: async () => pdf,
    verifyCertificate: async () => ({ valid: false }),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const form = new FormData();
    form.append("file", new File([pdf], "lab.pdf", { type: "application/pdf" }));
    const uploaded = await fetch(`${base}/api/certificates`, { method: "POST", body: form });
    assert.equal(uploaded.status, 201);
    assert.deepEqual(await uploaded.json(), { cid });
    const retrieved = await fetch(`${base}/api/certificates/${cid}`);
    assert.equal(retrieved.status, 200);
    assert.deepEqual(Buffer.from(await retrieved.arrayBuffer()), pdf);
    const verified = await fetch(`${base}/api/certificates/${cid}/verify`, { method: "POST", body: form });
    assert.deepEqual(await verified.json(), { valid: false });
    const missing = await fetch(`${base}/api/certificates`, { method: "POST", body: new FormData() });
    assert.equal(missing.status, 400);
    const crossOrigin = await fetch(`${base}/api/certificates`, {
      method: "POST", body: form, headers: { Origin: "https://untrusted.example" },
    });
    assert.equal(crossOrigin.status, 403);
  } finally {
    server.close();
    await once(server, "close");
  }
});
