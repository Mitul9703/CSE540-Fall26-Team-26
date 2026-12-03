// Tests for the browser modules frontend/lib/ipfs.js and frontend/lib/coldchain.js.
// Run with: npx hardhat test
//
// Node has the same Web APIs the browser modules use (crypto.subtle, fetch,
// Blob, FormData), so we can load and test them here. Network calls are
// replaced with fake fetch functions. The large-file path (over 256 KiB) loads
// a library from a CDN and is checked in a real browser instead.

const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const nodeIpfs = require("../scripts/ipfs");

const SAMPLE = path.join(__dirname, "..", "samples", "lab-certificate-sample.txt");

function fakeResponse({ ok = true, status = 200, json, bytes }) {
  return { ok, status, json: async () => json, arrayBuffer: async () => bytes };
}

async function rejectsWith(promise, pattern) {
  let error;
  try {
    await promise;
  } catch (err) {
    error = err;
  }
  expect(error, "expected the call to fail").to.be.an("error");
  expect(error.message).to.match(pattern);
}

describe("Frontend modules", function () {
  let web;
  let coldchain;
  before(async function () {
    web = await import("../frontend/lib/ipfs.js");
    coldchain = await import("../frontend/lib/coldchain.js");
  });

  describe("ipfs.js (browser)", function () {
    it("computes the same CID as the Node scripts for the sample certificate", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      expect(await web.computeCid(new Uint8Array(bytes))).to.equal(await nodeIpfs.computeCid(bytes));
    });

    it("agrees with the Node scripts across sizes up to one full block", async function () {
      for (const size of [1, 2, 3, 4, 5, 31, 1000, 65537, 262143, 262144]) {
        const bytes = crypto.randomBytes(size);
        expect(await web.computeCid(new Uint8Array(bytes)), `size ${size}`).to.equal(
          await nodeIpfs.computeCid(bytes)
        );
      }
    });

    it("accepts a Blob / File as input", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      expect(await web.computeCid(new Blob([bytes]))).to.equal(await nodeIpfs.computeCid(bytes));
    });

    it("rejects an empty file", async function () {
      await rejectsWith(web.computeCid(new Uint8Array()), /empty/);
    });

    it("builds gateway links", function () {
      expect(web.certificateUrl("bafkreiabc")).to.equal("https://gateway.pinata.cloud/ipfs/bafkreiabc");
      expect(web.certificateUrl("bafkreiabc", "my.mypinata.cloud/")).to.equal("https://my.mypinata.cloud/ipfs/bafkreiabc");
    });

    it("verifies a downloaded certificate and catches forged bytes", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      const cid = await nodeIpfs.computeCid(bytes);

      const good = await web.verifyCertificate(cid, { fetchFn: async () => fakeResponse({ bytes }) });
      expect(good).to.include({ valid: true, onChainCid: cid, computedCid: cid });

      const forged = await web.verifyCertificate(cid, {
        fetchFn: async () => fakeResponse({ bytes: Buffer.from("Result: PASS (forged)") }),
      });
      expect(forged.valid).to.equal(false);
    });

    it("reports a failed download", async function () {
      await rejectsWith(
        web.verifyCertificate("bafkreiabc", { fetchFn: async () => fakeResponse({ ok: false, status: 504 }) }),
        /HTTP 504/
      );
    });

    it("checks a user-supplied copy against the on-chain CID", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      const cid = await nodeIpfs.computeCid(bytes);
      expect((await web.verifyCertificateFile(new Blob([bytes]), cid)).valid).to.equal(true);
      const edited = Buffer.from(fs.readFileSync(SAMPLE, "utf8").replace("98.7%", "99.9%"));
      expect((await web.verifyCertificateFile(new Blob([edited]), cid)).valid).to.equal(false);
    });

    it("uploads to Pinata with cidVersion 1 and checks the returned CID", async function () {
      const bytes = fs.readFileSync(SAMPLE);
      const cid = await nodeIpfs.computeCid(bytes);
      const file = new File([bytes], "cert.txt");
      let sent;
      const r = await web.uploadCertificate(file, {
        jwt: "test-jwt",
        fetchFn: async (url, init) => {
          sent = init;
          return fakeResponse({ json: { IpfsHash: cid } });
        },
      });
      expect(r).to.include({ cid, name: "cert.txt" });
      expect(sent.headers.Authorization).to.equal("Bearer test-jwt");
      expect(JSON.parse(sent.body.get("pinataOptions"))).to.deep.equal({ cidVersion: 1 });

      await rejectsWith(
        web.uploadCertificate(file, { jwt: "x", fetchFn: async () => fakeResponse({ json: { IpfsHash: "bafkreiwrong" } }) }),
        /CID mismatch/
      );
      await rejectsWith(web.uploadCertificate(file, {}), /JWT/);
    });

    it("verifyBatchCertificate reads the CID from the contract", async function () {
      const [, manufacturer] = await ethers.getSigners();
      const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
      await contract.addManufacturer(manufacturer.address);
      const bytes = fs.readFileSync(SAMPLE);
      const cid = await nodeIpfs.computeCid(bytes);
      await contract.connect(manufacturer).registerBatch(5, "Insulin", cid);

      let url;
      const r = await web.verifyBatchCertificate(contract, 5, {
        fetchFn: async (u) => {
          url = u;
          return fakeResponse({ bytes });
        },
      });
      expect(url).to.equal(`https://gateway.pinata.cloud/ipfs/${cid}`);
      expect(r.valid).to.equal(true);
    });
  });

  describe("coldchain.js", function () {
    async function deployWithBreaches() {
      const [, manufacturer, distributor] = await ethers.getSigners();
      const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
      const deployBlock = (await contract.deploymentTransaction().wait()).blockNumber;
      await contract.addManufacturer(manufacturer.address);
      for (const id of [1, 2]) {
        await contract.connect(manufacturer).registerBatch(id, "Insulin", "bafkreiexample");
        await contract.connect(manufacturer).transferCustody(id, distributor.address);
        await contract.connect(distributor).updateStatus(id, 1);
      }
      const asDistributor = contract.connect(distributor);
      return { contract, asDistributor, deployBlock };
    }

    it("finds the contract's deployment block", async function () {
      const { contract, deployBlock } = await deployWithBreaches();
      expect(await coldchain.findDeploymentBlock(ethers.provider, await contract.getAddress())).to.equal(deployBlock);
    });

    it("lists only this batch's breaches, oldest first, with times", async function () {
      const { contract, asDistributor } = await deployWithBreaches();
      for (const t of [5, 15, 4, -1]) await asDistributor.recordTemperature(1, t);
      await asDistributor.recordTemperature(2, 30); // another batch

      const alerts = await coldchain.getColdChainAlerts(contract, 1);
      expect(alerts.map((a) => a.temperature)).to.deep.equal([15, -1]);
      expect(alerts[0].timestamp).to.be.instanceOf(Date);
      expect(alerts[0].txHash).to.match(/^0x[0-9a-f]{64}$/);
      expect(alerts[0].blockNumber).to.be.below(alerts[1].blockNumber);
    });

    it("gives a clear error when the RPC cannot look up old blocks", async function () {
      const { contract } = await deployWithBreaches();
      const address = await contract.getAddress();
      const nonArchive = {
        getBlockNumber: async () => 100,
        getCode: async (_a, block) => {
          if (block < 100) throw new Error("missing trie node");
          return "0x6080";
        },
      };
      await rejectsWith(coldchain.findDeploymentBlock(nonArchive, address), /cannot look up old blocks/);
    });

    it("returns an empty list for a batch without breaches", async function () {
      const { contract, asDistributor } = await deployWithBreaches();
      await asDistributor.recordTemperature(1, 6);
      expect(await coldchain.getColdChainAlerts(contract, 1)).to.deep.equal([]);
    });

    it("searches in windows so long block ranges still work", async function () {
      const { contract, asDistributor, deployBlock } = await deployWithBreaches();
      await asDistributor.recordTemperature(1, 12);
      await network.provider.send("hardhat_mine", ["0x6000"]); // 24576 empty blocks
      await asDistributor.recordTemperature(1, 0);
      const alerts = await coldchain.getColdChainAlerts(contract, 1, { fromBlock: deployBlock });
      expect(alerts.map((a) => a.temperature)).to.deep.equal([12, 0]);
    });
  });
});
