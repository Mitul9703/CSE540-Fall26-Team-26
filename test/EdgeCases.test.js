// Edge-case tests for the PharmaProvenance contract.
// Run with: npx hardhat test
//
// These cover the corners the main suite does not: the exact temperature limits,
// what a previous owner can still do after a handoff, revoked roles, calls on
// batches that do not exist, and how roles are reported.

const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("PharmaProvenance edge cases", function () {
  const ID = 42n;
  const MISSING = 999n;

  async function deployFixture() {
    const [admin, manufacturer, distributor, pharmacy, regulator, stranger] =
      await ethers.getSigners();

    const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
    await contract.waitForDeployment();

    await contract.addManufacturer(manufacturer.address);
    await contract.addDistributor(distributor.address);
    await contract.addPharmacy(pharmacy.address);
    await contract.addRegulator(regulator.address);

    return { contract, admin, manufacturer, distributor, pharmacy, regulator, stranger };
  }

  // Batch 42 registered by the manufacturer, still in its custody.
  async function registeredFixture() {
    const f = await deployFixture();
    await f.contract.connect(f.manufacturer).registerBatch(ID, "Insulin", "bafkreiedgecase");
    return f;
  }

  describe("temperature limits (safe range is 2 to 8 C, inclusive)", function () {
    it("exposes the limits as public constants", async function () {
      const { contract } = await loadFixture(deployFixture);
      expect(await contract.MIN_TEMP_C()).to.equal(2n);
      expect(await contract.MAX_TEMP_C()).to.equal(8n);
    });

    it("does not flag readings exactly at 2 C or 8 C", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(contract.connect(manufacturer).recordTemperature(ID, 2))
        .to.not.emit(contract, "ColdChainBreached");
      await expect(contract.connect(manufacturer).recordTemperature(ID, 8))
        .to.not.emit(contract, "ColdChainBreached");
      expect((await contract.getBatch(ID)).coldChainBreached).to.equal(false);
    });

    it("flags 9 C, just above the range", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(contract.connect(manufacturer).recordTemperature(ID, 9))
        .to.emit(contract, "ColdChainBreached")
        .withArgs(ID, 9);
    });

    it("flags 1 C, just below the range", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(contract.connect(manufacturer).recordTemperature(ID, 1))
        .to.emit(contract, "ColdChainBreached")
        .withArgs(ID, 1);
    });

    it("emits an event for every breach, not only the first", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await contract.connect(manufacturer).recordTemperature(ID, 15);
      await contract.connect(manufacturer).recordTemperature(ID, -3);
      const breaches = await contract.queryFilter(contract.filters.ColdChainBreached(ID));
      expect(breaches.map((e) => e.args.temperature)).to.deep.equal([15n, -3n]);
    });

    it("rejects a reading for a batch that does not exist", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      await expect(
        contract.connect(manufacturer).recordTemperature(MISSING, 5)
      ).to.be.revertedWith("Batch does not exist");
    });
  });

  describe("after a handoff", function () {
    it("the previous owner can no longer transfer, update or report temperature", async function () {
      const { contract, manufacturer, distributor, pharmacy } =
        await loadFixture(registeredFixture);
      await contract.connect(manufacturer).transferCustody(ID, distributor.address);

      await expect(
        contract.connect(manufacturer).transferCustody(ID, pharmacy.address)
      ).to.be.revertedWith("Caller is not the current owner");
      await expect(
        contract.connect(manufacturer).updateStatus(ID, 1)
      ).to.be.revertedWith("Caller is not the current owner");
      await expect(
        contract.connect(manufacturer).recordTemperature(ID, 20)
      ).to.be.revertedWith("Caller is not the current owner");

      expect((await contract.getBatch(ID)).coldChainBreached).to.equal(false);
    });

    it("the status can skip ahead, but never repeat the current one", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(contract.connect(manufacturer).updateStatus(ID, 2))
        .to.emit(contract, "StatusUpdated")
        .withArgs(ID, 2);
      await expect(
        contract.connect(manufacturer).updateStatus(ID, 2)
      ).to.be.revertedWith("Status can only move forward");
    });

    it("the status cannot be set to Created again on a new batch", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(
        contract.connect(manufacturer).updateStatus(ID, 0)
      ).to.be.revertedWith("Status can only move forward");
    });
  });

  describe("certification", function () {
    it("does not depend on custody: the regulator certifies without owning", async function () {
      const { contract, manufacturer, regulator } = await loadFixture(registeredFixture);
      await contract.connect(regulator).certifyBatch(ID);

      const batch = await contract.getBatch(ID);
      expect(batch.certified).to.equal(true);
      expect(batch.currentOwner).to.equal(manufacturer.address);
      expect((await contract.getHistory(ID)).length).to.equal(1);
    });

    it("rejects certifying a batch that does not exist", async function () {
      const { contract, regulator } = await loadFixture(deployFixture);
      await expect(
        contract.connect(regulator).certifyBatch(MISSING)
      ).to.be.revertedWith("Batch does not exist");
    });

    it("the current owner cannot certify their own batch", async function () {
      const { contract, manufacturer } = await loadFixture(registeredFixture);
      await expect(
        contract.connect(manufacturer).certifyBatch(ID)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });
  });

  describe("roles", function () {
    it("a revoked manufacturer can no longer register batches", async function () {
      const { contract, manufacturer } = await loadFixture(deployFixture);
      const role = await contract.MANUFACTURER_ROLE();
      await contract.revokeRole(role, manufacturer.address);

      expect(await contract.getRoleOf(manufacturer.address)).to.equal("None");
      await expect(
        contract.connect(manufacturer).registerBatch(ID, "Insulin", "bafkreiedgecase")
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("a revoked manufacturer still controls batches it already owns", async function () {
      const { contract, manufacturer, distributor } = await loadFixture(registeredFixture);
      await contract.revokeRole(await contract.MANUFACTURER_ROLE(), manufacturer.address);

      await expect(contract.connect(manufacturer).transferCustody(ID, distributor.address))
        .to.emit(contract, "CustodyTransferred")
        .withArgs(ID, manufacturer.address, distributor.address);
    });

    it("reports every role by name", async function () {
      const { contract, admin, manufacturer, distributor, pharmacy, regulator } =
        await loadFixture(deployFixture);
      expect(await contract.getRoleOf(admin.address)).to.equal("Admin");
      expect(await contract.getRoleOf(manufacturer.address)).to.equal("Manufacturer");
      expect(await contract.getRoleOf(distributor.address)).to.equal("Distributor");
      expect(await contract.getRoleOf(pharmacy.address)).to.equal("Pharmacy");
      expect(await contract.getRoleOf(regulator.address)).to.equal("Regulator");
    });

    it("reports Admin first when the admin also holds a supply-chain role", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      await contract.addManufacturer(admin.address);
      expect(await contract.getRoleOf(admin.address)).to.equal("Admin");
      expect(await contract.hasRole(await contract.MANUFACTURER_ROLE(), admin.address))
        .to.equal(true);
    });

    it("a stranger cannot revoke someone else's role", async function () {
      const { contract, manufacturer, stranger } = await loadFixture(deployFixture);
      const role = await contract.MANUFACTURER_ROLE();
      await expect(
        contract.connect(stranger).revokeRole(role, manufacturer.address)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
      expect(await contract.hasRole(role, manufacturer.address)).to.equal(true);
    });
  });

  describe("reads on missing batches", function () {
    it("getBatch and getHistory revert for an unknown id", async function () {
      const { contract } = await loadFixture(deployFixture);
      await expect(contract.getBatch(MISSING)).to.be.revertedWith("Batch does not exist");
      await expect(contract.getHistory(MISSING)).to.be.revertedWith("Batch does not exist");
    });

    it("getAllBatchIds is empty before any registration", async function () {
      const { contract } = await loadFixture(deployFixture);
      expect((await contract.getAllBatchIds()).length).to.equal(0);
    });
  });
});
