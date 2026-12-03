// Tests for the IPFS certificate module (scripts/ipfs.js).
// Run with: npx hardhat test
//
// These run fully offline. Pinata and the IPFS gateway are replaced with fake
// fetch functions, so no API key or internet connection is needed.

const { expect } = require("chai");
const { ethers } = require("hardhat");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const ipfs = require("../scripts/ipfs");

const SAMPLE = path.join(__dirname, "..", "samples", "lab-certificate-sample.txt");

// Independent reference for small files: a CIDv1 with raw leaves of a file that
// fits in one block is "b" + base32(0x01 0x55 0x12 0x20 + sha256(bytes)).
// Computing it by hand here double-checks the library we use.
function referenceRawCid(bytes) {
  const digest = crypto.createHash("sha256").update(bytes).digest();
  const raw = Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), digest]);
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0, value = 0, out = "";
  for (const byte of raw) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return "b" + out;
}

function fakeResponse({ ok = true, status = 200, json, bytes }) {
  return {
    ok,
    status,
    json: async () => json,
    text: async () => JSON.stringify(json ?? ""),
    arrayBuffer: async () => bytes,
  };
}

describe("IPFS certificates", function () {
  describe("CID computation", function () {
    it("matches the hand-computed CIDv1 for a small certificate", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      const cid = await ipfs.computeCid(bytes);
      expect(cid).to.equal(referenceRawCid(bytes));
      expect(cid.startsWith("bafkrei")).to.equal(true);
    });

    it("is deterministic", async function () {
      expect(await ipfs.computeFileCid(SAMPLE)).to.equal(await ipfs.computeFileCid(SAMPLE));
    });

    it("changes when even one byte of the file changes", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      const edited = Buffer.from(bytes);
      edited[edited.length - 2] ^= 1;
      expect(await ipfs.computeCid(edited)).to.not.equal(await ipfs.computeCid(bytes));
    });

    it("handles files larger than one IPFS block (256 KiB)", async function () {
      const big = crypto.randomBytes(600 * 1024);
      const cid = await ipfs.computeCid(big);
      expect(cid.startsWith("bafybei")).to.equal(true); // a DAG root, not a single raw block
    });
  });

  describe("upload to Pinata", function () {
    it("sends the file to Pinata V3 and returns the CID", async function () {
      const expected = await ipfs.computeFileCid(SAMPLE);
      let request;
      const fetchFn = async (url, init) => {
        request = { url, init };
        return fakeResponse({ json: { data: { cid: expected } } });
      };
      const r = await ipfs.uploadCertificate(SAMPLE, { jwt: "test-jwt", fetchFn });

      expect(r.cid).to.equal(expected);
      expect(request.url).to.equal("https://uploads.pinata.cloud/v3/files");
      expect(request.init.headers.Authorization).to.equal("Bearer test-jwt");
      expect(request.init.body.get("network")).to.equal("public");
      expect(request.init.body.get("file").name).to.equal(path.basename(SAMPLE));
    });

    it("fails loudly if Pinata returns a different CID than the file's", async function () {
      const fetchFn = async () => fakeResponse({ json: { data: { cid: "bafkreiwrong" } } });
      let error;
      try {
        await ipfs.uploadCertificate(SAMPLE, { jwt: "test-jwt", fetchFn });
      } catch (err) {
        error = err;
      }
      expect(error?.message).to.match(/CID differs/);
    });

    it("reports Pinata HTTP errors", async function () {
      const fetchFn = async () => fakeResponse({ ok: false, status: 401, json: { error: "bad key" } });
      let error;
      try {
        await ipfs.uploadCertificate(SAMPLE, { jwt: "bad", fetchFn });
      } catch (err) {
        error = err;
      }
      expect(error?.message).to.match(/HTTP 401/);
    });

    it("requires a Pinata JWT", async function () {
      const saved = process.env.PINATA_JWT;
      delete process.env.PINATA_JWT;
      let error;
      try {
        await ipfs.uploadCertificate(SAMPLE, { fetchFn: async () => fakeResponse({}) });
      } catch (err) {
        error = err;
      }
      if (saved !== undefined) process.env.PINATA_JWT = saved;
      expect(error?.message).to.match(/PINATA_JWT/);
    });
  });

  describe("verification against the chain", function () {
    const ID = 42n;

    async function registeredBatch() {
      const [, manufacturer] = await ethers.getSigners();
      const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
      await contract.addManufacturer(manufacturer.address);
      const cid = await ipfs.computeFileCid(SAMPLE);
      await contract.connect(manufacturer).registerBatch(ID, "Insulin", cid);
      return { contract, cid };
    }

    it("accepts the original certificate (local copy)", async function () {
      const { contract, cid } = await registeredBatch();
      const r = await ipfs.verifyBatchCertificate(contract, ID, { filePath: SAMPLE });
      expect(r).to.include({ valid: true, onChainCid: cid, computedCid: cid });
    });

    it("detects an edited certificate (local copy)", async function () {
      const { contract } = await registeredBatch();
      const tmp = path.join(os.tmpdir(), `cert-tampered-${process.pid}.txt`);
      fs.writeFileSync(tmp, fs.readFileSync(SAMPLE, "utf8").replace("98.7%", "99.9%"));
      try {
        const r = await ipfs.verifyBatchCertificate(contract, ID, { filePath: tmp });
        expect(r.valid).to.equal(false);
      } finally {
        fs.unlinkSync(tmp);
      }
    });

    it("downloads by the on-chain CID and verifies the bytes", async function () {
      const { contract, cid } = await registeredBatch();
      let url;
      const fetchFn = async (u) => {
        url = u;
        return fakeResponse({ bytes: fs.readFileSync(SAMPLE) });
      };
      const r = await ipfs.verifyBatchCertificate(contract, ID, { fetchFn });
      expect(url.endsWith(`/ipfs/${cid}`)).to.equal(true);
      expect(r.valid).to.equal(true);
    });

    it("does not trust a gateway that serves different bytes", async function () {
      const { contract } = await registeredBatch();
      const fetchFn = async () => fakeResponse({ bytes: Buffer.from("forged certificate") });
      const r = await ipfs.verifyBatchCertificate(contract, ID, { fetchFn });
      expect(r.valid).to.equal(false);
    });
  });
});
