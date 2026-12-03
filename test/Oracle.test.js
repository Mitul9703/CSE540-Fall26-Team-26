// Tests for the simulated temperature oracle (scripts/oracle.js).
// Run with: npx hardhat test
//
// They run the real oracle code against a fresh contract on Hardhat's
// in-memory chain, with a 0 ms interval so the tests are fast.

const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { runOracle, normalReading, isOutOfRange, parseArgs } = require("../scripts/oracle");

describe("Temperature oracle", function () {
  const ID = 7n;
  const quiet = () => {};

  // Assert that a promise rejects with a message matching the pattern.
  async function expectReject(promise, pattern) {
    let error;
    try {
      await promise;
    } catch (err) {
      error = err;
    }
    expect(error, "expected the call to fail").to.be.an("error");
    expect(error.message).to.match(pattern);
  }

  // Batch 7 registered by the manufacturer, handed to the distributor, and Shipped.
  async function shippedBatchFixture() {
    const [, manufacturer, distributor, , , stranger] = await ethers.getSigners();
    const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
    await contract.addManufacturer(manufacturer.address);
    await contract.addDistributor(distributor.address);
    await contract.connect(manufacturer).registerBatch(ID, "Insulin", "bafkreiexample");
    await contract.connect(manufacturer).transferCustody(ID, distributor.address);
    await contract.connect(distributor).updateStatus(ID, 1); // Shipped
    return { contract, manufacturer, distributor, stranger };
  }

  describe("reading generator", function () {
    it("normal readings always stay inside 3-7 C", function () {
      for (const r of [0, 0.2, 0.5, 0.999999]) {
        const t = normalReading(() => r);
        expect(t).to.be.within(3, 7);
        expect(isOutOfRange(t)).to.equal(false);
      }
    });

    it("treats values outside 2-8 C as out of range", function () {
      expect(isOutOfRange(1)).to.equal(true);
      expect(isOutOfRange(2)).to.equal(false);
      expect(isOutOfRange(8)).to.equal(false);
      expect(isOutOfRange(9)).to.equal(true);
    });
  });

  describe("on-chain behaviour", function () {
    it("sends safe readings without flagging the batch", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      const sent = await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 4, intervalMs: 0, log: quiet,
      });
      expect(sent).to.have.length(4);
      expect(sent.every((r) => !r.breachEvent)).to.equal(true);
      expect((await contract.getBatch(ID)).coldChainBreached).to.equal(false);
    });

    it("an injected 15 C reading flags the batch and emits ColdChainBreached", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      const sent = await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 3, intervalMs: 0,
        breachAt: 2, breachTemp: 15, log: quiet,
      });
      expect(sent[1]).to.include({ tempC: 15, breachEvent: true });
      expect(sent[0].breachEvent).to.equal(false);
      expect((await contract.getBatch(ID)).coldChainBreached).to.equal(true);

      const events = await contract.queryFilter(contract.filters.ColdChainBreached(ID));
      expect(events).to.have.length(1);
      expect(events[0].args.temperature).to.equal(15n);
    });

    it("a too-cold reading (freezing) also counts as a breach", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      const sent = await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 1, intervalMs: 0,
        breachAt: 1, breachTemp: -1, log: quiet,
      });
      expect(sent[0].breachEvent).to.equal(true);
    });

    it("the breach flag stays set after later safe readings", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 5, intervalMs: 0,
        breachAt: 1, log: quiet,
      });
      expect((await contract.getBatch(ID)).coldChainBreached).to.equal(true);
    });

    it("stops early when asked (Ctrl+C)", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      let n = 0;
      const sent = await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 0, intervalMs: 0,
        log: () => n++, shouldStop: () => n >= 3, // 1 start line + 2 readings
      });
      expect(sent).to.have.length(2);
    });
  });

  describe("pre-flight checks", function () {
    it("refuses to run from a wallet that is not the current owner", async function () {
      const { contract, manufacturer } = await loadFixture(shippedBatchFixture);
      await expectReject(
        runOracle({ contract: contract.connect(manufacturer), batchId: ID, readings: 1, intervalMs: 0, log: quiet }),
        /not the current owner/
      );
    });

    it("refuses a batch that does not exist", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      await expectReject(
        runOracle({ contract: contract.connect(distributor), batchId: 999n, readings: 1, intervalMs: 0, log: quiet }),
        /does not exist/
      );
    });

    it("refuses a batch that is not Shipped unless --any-status is used", async function () {
      const { contract, distributor } = await loadFixture(shippedBatchFixture);
      await contract.connect(distributor).updateStatus(ID, 2); // Received
      await expectReject(
        runOracle({ contract: contract.connect(distributor), batchId: ID, readings: 1, intervalMs: 0, log: quiet }),
        /not "Shipped"/
      );

      const sent = await runOracle({
        contract: contract.connect(distributor), batchId: ID, readings: 1, intervalMs: 0,
        anyStatus: true, log: quiet,
      });
      expect(sent).to.have.length(1);
    });

    it("the contract itself rejects readings from a non-owner", async function () {
      const { contract, stranger } = await loadFixture(shippedBatchFixture);
      await expect(contract.connect(stranger).recordTemperature(ID, 5)).to.be.revertedWith(
        "Caller is not the current owner"
      );
    });
  });

  describe("command line options", function () {
    it("parses the demo options", function () {
      const a = parseArgs(["--batch", "1", "--readings", "8", "--interval", "2", "--breach-at", "5", "--breach-temp", "15"]);
      expect(a).to.include({ batch: "1", readings: 8, interval: 2, breachAt: 5, breachTemp: 15, anyStatus: false });
    });

    it("rejects unknown options", function () {
      expect(() => parseArgs(["--nope"])).to.throw(/Unknown option/);
    });
  });
});
