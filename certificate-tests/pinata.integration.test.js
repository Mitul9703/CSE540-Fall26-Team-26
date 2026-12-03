const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const hre = require("hardhat");
const { once } = require("node:events");
require("dotenv").config();
const { uploadCertificate, retrieveCertificate, verifyCertificate, stopVerifiedFetch } = require("../server/certificates");
const { createServer } = require("../server/certificate-api");
const { computeCid } = require("../scripts/ipfs");
const PREVIOUS_LARGE_CID = "bafybeict643rdmuaf4svkgvtfl7yo2fw6glsvalyvbusptmgipdbhhjrbu";
test.after(stopVerifiedFetch);

const demoDirectory = path.join(__dirname, "..", "demo", "certificates");

async function retrieveWithRetry(cid) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await retrieveCertificate(cid);
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}

test("live Pinata, verified IPFS retrieval, and local-chain CID round trip", {
  skip: !process.env.PINATA_JWT && "Set PINATA_JWT in .env to run this live test.",
  timeout: 300000,
}, async t => {
  // A real Pinata test publishes files, but Ethereum writes must remain local.
  assert.equal(hre.network.name, "hardhat");

  const originalName = "insulin-certificate-original.pdf";
  const original = await fs.readFile(path.join(demoDirectory, originalName));
  const modified = await fs.readFile(path.join(demoDirectory, "insulin-certificate-modified.pdf"));
  const largeName = "insulin-certificate-chunked.pdf";
  const large = await fs.readFile(path.join(demoDirectory, largeName));
  assert.ok(large.length > 2 * 1024 * 1024, "Large PDF must exceed 2 MiB.");

  const { cid } = await uploadCertificate({ bytes: original, filename: originalName });
  t.diagnostic(`Original certificate CID: ${cid}`);
  assert.deepEqual(await retrieveWithRetry(cid), original);
  assert.deepEqual(await verifyCertificate({ cid, bytes: original, filename: originalName }), { valid: true });
  assert.deepEqual(await verifyCertificate({ cid, bytes: modified, filename: originalName }), { valid: false });

  // This PDF was already pinned during preparation; avoid another upload.
  const largeCid = PREVIOUS_LARGE_CID;
  assert.equal(await computeCid(large), largeCid);
  t.diagnostic(`Large certificate: ${large.length} bytes; CID: ${largeCid}`);
  assert.deepEqual(await retrieveWithRetry(largeCid), large);
  assert.deepEqual(await verifyCertificate({ cid: largeCid, bytes: large, filename: largeName }), { valid: true });

  const [admin, manufacturer] = await hre.ethers.getSigners();
  const Factory = await hre.ethers.getContractFactory("PharmaProvenance");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();
  await (await contract.connect(admin).addManufacturer(manufacturer.address)).wait();
  await (await contract.connect(manufacturer).registerBatch(26, "Synthetic insulin", cid)).wait();
  const onChainCid = (await contract.getBatch(26)).certificateHash;
  assert.equal(onChainCid, cid);
  assert.deepEqual(await retrieveWithRetry(onChainCid), original);
  assert.deepEqual(await verifyCertificate({ cid: onChainCid, bytes: original, filename: originalName }), { valid: true });
  t.diagnostic(`Local Hardhat contract: ${await contract.getAddress()}; batch 26 CID round trip passed.`);

  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const apiBaseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const web = await import("../frontend/lib/ipfs.js");
    const uploadedViaBrowserHelper = await web.uploadCertificate(
      new File([original], originalName, { type: "application/pdf" }), { apiBaseUrl }
    );
    assert.equal(uploadedViaBrowserHelper.cid, cid);
    const browserResult = await web.verifyBatchCertificate(contract, 26, { apiBaseUrl });
    assert.equal(browserResult.valid, true);
    assert.deepEqual(Buffer.from(browserResult.bytes), original);
    const form = new FormData();
    form.append("file", new File([modified], originalName, { type: "application/pdf" }));
    const failed = await fetch(`${apiBaseUrl}/api/certificates/${cid}/verify`, { method: "POST", body: form });
    assert.equal(failed.status, 200);
    assert.deepEqual(await failed.json(), { valid: false });
    t.diagnostic("Local HTTP API and browser helper uploaded and verified the on-chain CID; modified PDF rejected.");
  } finally {
    server.close();
    await once(server, "close");
  }
});
