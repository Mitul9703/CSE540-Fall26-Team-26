// Tests for the PharmaProvenance contract.
// Run with: npx hardhat test
//
// These tests cover the main flow (register, transfer, status, temperature,
// certify, read) and the failure cases (wrong role, bad input, bad order), so we
// know the access control and validation actually work.

const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("PharmaProvenance", function () {
  // Deploy a fresh contract and hand out the roles. Returns everything the tests need.
  async function deployFixture() {
    const [admin, manufacturer, distributor, pharmacy, regulator, stranger] =
      await ethers.getSigners();

    const Factory = await ethers.getContractFactory("PharmaProvenance");
    const contract = await Factory.deploy();
    await contract.waitForDeployment();

    await contract.addManufacturer(manufacturer.address);
    await contract.addDistributor(distributor.address);
    await contract.addPharmacy(pharmacy.address);
    await contract.addRegulator(regulator.address);

    return { contract, admin, manufacturer, distributor, pharmacy, regulator, stranger };
  }

  // Status enum: Created = 0, Shipped = 1, Received = 2, Dispensed = 3

  describe("Setup and roles", function () {
    it("makes the deployer the admin", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
      expect(await contract.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.equal(true);
    });

    it("lets the admin assign roles", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      expect(await contract.getRoleOf(manufacturer.address)).to.equal("Manufacturer");
    });

    it("stops a non-admin from assigning roles", async function () {
      const { contract, stranger } = await loadFixture(deployFixture);
      await expect(
        contract.connect(stranger).addManufacturer(stranger.address)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });
  });

  describe("registerBatch", function () {
    it("lets a manufacturer register a batch and emits the event", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await expect(contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1"))
        .to.emit(contract, "BatchRegistered")
        .withArgs(1, "Insulin", manufacturer.address);
    });

    it("blocks a non-manufacturer", async function () {
      const { contract, stranger } = await loadFixture(deployFixture);
      await expect(
        contract.connect(stranger).registerBatch(1, "Insulin", "QmHash1")
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("rejects a zero id", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await expect(
        contract.connect(manufacturer).registerBatch(0, "Insulin", "QmHash1")
      ).to.be.revertedWith("Batch ID cannot be zero");
    });

    it("rejects an empty drug name", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await expect(
        contract.connect(manufacturer).registerBatch(1, "", "QmHash1")
      ).to.be.revertedWith("Drug name cannot be empty");
    });

    it("rejects an empty certificate hash", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await expect(
        contract.connect(manufacturer).registerBatch(1, "Insulin", "")
      ).to.be.revertedWith("Certificate hash cannot be empty");
    });

    it("rejects a duplicate batch id", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1")
      ).to.be.revertedWith("Batch ID already used");
    });
  });

  describe("transferCustody", function () {
    it("lets the current owner transfer and records history", async function () {
      const { contract, manufacturer, distributor } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(contract.connect(manufacturer).transferCustody(1, distributor.address))
        .to.emit(contract, "CustodyTransferred")
        .withArgs(1, manufacturer.address, distributor.address);

      const history = await contract.getHistory(1);
      expect(history.length).to.equal(2);
      expect(history[1]).to.equal(distributor.address);
    });

    it("blocks someone who is not the current owner", async function () {
      const { contract, manufacturer, distributor, stranger } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(stranger).transferCustody(1, distributor.address)
      ).to.be.revertedWith("Caller is not the current owner");
    });

    it("rejects the zero address", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(manufacturer).transferCustody(1, ethers.ZeroAddress)
      ).to.be.revertedWith("New owner cannot be the zero address");
    });

    it("rejects transferring to yourself", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(manufacturer).transferCustody(1, manufacturer.address)
      ).to.be.revertedWith("New owner must be different from current owner");
    });

    it("rejects a batch that does not exist", async function () {
      const { contract, manufacturer, distributor } = await loadFixture(deployFixture);
      await expect(
        contract.connect(manufacturer).transferCustody(999, distributor.address)
      ).to.be.revertedWith("Batch does not exist");
    });
  });

  describe("updateStatus", function () {
    it("lets the owner move the status forward", async function () {
      const { contract, manufacturer, distributor } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(manufacturer).transferCustody(1, distributor.address);
      await expect(contract.connect(distributor).updateStatus(1, 1))
        .to.emit(contract, "StatusUpdated")
        .withArgs(1, 1);
    });

    it("stops the status from going backward", async function () {
      const { contract, manufacturer, distributor } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(manufacturer).transferCustody(1, distributor.address);
      await contract.connect(distributor).updateStatus(1, 1);
      await expect(
        contract.connect(distributor).updateStatus(1, 0)
      ).to.be.revertedWith("Status can only move forward");
    });

    it("blocks a non-owner", async function () {
      const { contract, manufacturer, stranger } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(stranger).updateStatus(1, 1)
      ).to.be.revertedWith("Caller is not the current owner");
    });
  });

  describe("recordTemperature", function () {
    it("does not flag a safe reading", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(manufacturer).recordTemperature(1, 5);
      const batch = await contract.getBatch(1);
      expect(batch.coldChainBreached).to.equal(false);
    });

    it("treats both temperature limits as safe, inclusive boundaries", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");

      const min = await contract.MIN_TEMP_C();
      const max = await contract.MAX_TEMP_C();
      await contract.connect(manufacturer).recordTemperature(1, min);
      await contract.connect(manufacturer).recordTemperature(1, max);

      expect((await contract.getBatch(1)).coldChainBreached).to.equal(false);
      expect(await contract.queryFilter(contract.filters.ColdChainBreached(1))).to.have.length(0);
    });

    it("flags readings immediately outside either temperature limit", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");

      const min = await contract.MIN_TEMP_C();
      const max = await contract.MAX_TEMP_C();
      const tooCold = min - 1n;
      const tooWarm = max + 1n;
      await contract.connect(manufacturer).recordTemperature(1, tooCold);
      await contract.connect(manufacturer).recordTemperature(1, tooWarm);

      expect((await contract.getBatch(1)).coldChainBreached).to.equal(true);
      const breaches = await contract.queryFilter(contract.filters.ColdChainBreached(1));
      expect(breaches.map((event) => event.args.temperature)).to.deep.equal([tooCold, tooWarm]);
    });

    it("flags and emits when a reading is too warm", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(contract.connect(manufacturer).recordTemperature(1, 15))
        .to.emit(contract, "ColdChainBreached")
        .withArgs(1, 15);
      const batch = await contract.getBatch(1);
      expect(batch.coldChainBreached).to.equal(true);
    });

    it("flags a reading that is too cold", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(manufacturer).recordTemperature(1, -5);
      const batch = await contract.getBatch(1);
      expect(batch.coldChainBreached).to.equal(true);
    });
  });

  describe("certifyBatch", function () {
    it("lets a regulator certify", async function () {
      const { contract, manufacturer, regulator } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(contract.connect(regulator).certifyBatch(1))
        .to.emit(contract, "BatchCertified")
        .withArgs(1, regulator.address);
      const batch = await contract.getBatch(1);
      expect(batch.certified).to.equal(true);
    });

    it("blocks a non-regulator", async function () {
      const { contract, manufacturer, stranger } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await expect(
        contract.connect(stranger).certifyBatch(1)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("rejects certifying twice", async function () {
      const { contract, manufacturer, regulator } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(regulator).certifyBatch(1);
      await expect(
        contract.connect(regulator).certifyBatch(1)
      ).to.be.revertedWith("Batch is already certified");
    });
  });

  describe("Read functions", function () {
    it("returns the full batch record and the list of ids", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await contract.connect(manufacturer).registerBatch(1, "Insulin", "QmHash1");
      await contract.connect(manufacturer).registerBatch(2, "Vaccine", "QmHash2");

      const batch = await contract.getBatch(1);
      expect(batch.drugName).to.equal("Insulin");

      const ids = await contract.getAllBatchIds();
      expect(ids.length).to.equal(2);
    });

    it("reports the role of an account", async function () {
      const { contract, regulator, stranger } = await loadFixture(deployFixture);
      expect(await contract.getRoleOf(regulator.address)).to.equal("Regulator");
      expect(await contract.getRoleOf(stranger.address)).to.equal("None");
    });
  });
});
