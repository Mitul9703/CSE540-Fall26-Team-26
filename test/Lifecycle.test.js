// End-to-end lifecycle tests for the PharmaProvenance contract.
// Run with: npx hardhat test
//
// PharmaProvenance.test.js checks each function on its own. These tests walk a
// batch through the whole supply chain (manufacturer -> distributor -> pharmacy)
// and check that the record a patient would read at the end is complete and right.

const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("Batch lifecycle (end to end)", function () {
  // Status enum: Created = 0, Shipped = 1, Received = 2, Dispensed = 3
  const CREATED = 0n;
  const SHIPPED = 1n;
  const RECEIVED = 2n;
  const DISPENSED = 3n;

  const ID = 1001n;
  const DRUG = "Insulin";
  const CID = "bafkreilifecycletestcid";

  async function deployFixture() {
    const [admin, manufacturer, distributor, pharmacy, regulator, patient] =
      await ethers.getSigners();

    const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
    await contract.waitForDeployment();

    await contract.addManufacturer(manufacturer.address);
    await contract.addDistributor(distributor.address);
    await contract.addPharmacy(pharmacy.address);
    await contract.addRegulator(regulator.address);

    return { contract, admin, manufacturer, distributor, pharmacy, regulator, patient };
  }

  // Runs the happy path from registration to dispensing. Returns the fixture.
  async function dispensedBatchFixture() {
    const f = await deployFixture();
    const { contract, manufacturer, distributor, pharmacy, regulator } = f;

    await contract.connect(manufacturer).registerBatch(ID, DRUG, CID);
    await contract.connect(manufacturer).transferCustody(ID, distributor.address);
    await contract.connect(distributor).updateStatus(ID, SHIPPED);
    await contract.connect(distributor).recordTemperature(ID, 4);
    await contract.connect(distributor).recordTemperature(ID, 6);
    await contract.connect(regulator).certifyBatch(ID);
    await contract.connect(distributor).transferCustody(ID, pharmacy.address);
    await contract.connect(pharmacy).updateStatus(ID, RECEIVED);
    await contract.connect(pharmacy).updateStatus(ID, DISPENSED);

    return f;
  }

  it("ends with the pharmacy as owner, Dispensed, certified and not breached", async function () {
    const { contract, pharmacy } = await loadFixture(dispensedBatchFixture);
    const batch = await contract.getBatch(ID);

    expect(batch.id).to.equal(ID);
    expect(batch.drugName).to.equal(DRUG);
    expect(batch.currentOwner).to.equal(pharmacy.address);
    expect(batch.status).to.equal(DISPENSED);
    expect(batch.certified).to.equal(true);
    expect(batch.coldChainBreached).to.equal(false);
    expect(batch.certificateHash).to.equal(CID);
    expect(batch.exists).to.equal(true);
  });

  it("keeps the full custody history in order", async function () {
    const { contract, manufacturer, distributor, pharmacy } =
      await loadFixture(dispensedBatchFixture);
    const history = await contract.getHistory(ID);
    expect([...history]).to.deep.equal([
      manufacturer.address,
      distributor.address,
      pharmacy.address,
    ]);
  });

  it("emits one event per step, which rebuilds the same history", async function () {
    const { contract, manufacturer, distributor, pharmacy, regulator } =
      await loadFixture(dispensedBatchFixture);

    const registered = await contract.queryFilter(contract.filters.BatchRegistered(ID));
    expect(registered.length).to.equal(1);
    expect(registered[0].args.manufacturer).to.equal(manufacturer.address);

    const transfers = await contract.queryFilter(contract.filters.CustodyTransferred(ID));
    expect(transfers.map((e) => [e.args.from, e.args.to])).to.deep.equal([
      [manufacturer.address, distributor.address],
      [distributor.address, pharmacy.address],
    ]);

    const statuses = await contract.queryFilter(contract.filters.StatusUpdated(ID));
    expect(statuses.map((e) => e.args.newStatus)).to.deep.equal([SHIPPED, RECEIVED, DISPENSED]);

    const certified = await contract.queryFilter(contract.filters.BatchCertified(ID));
    expect(certified.length).to.equal(1);
    expect(certified[0].args.regulator).to.equal(regulator.address);

    const breaches = await contract.queryFilter(contract.filters.ColdChainBreached(ID));
    expect(breaches.length).to.equal(0);
  });

  it("lets anyone (a patient with no role) read the final record", async function () {
    const { contract, patient } = await loadFixture(dispensedBatchFixture);
    const asPatient = contract.connect(patient);

    expect(await asPatient.getRoleOf(patient.address)).to.equal("None");
    expect((await asPatient.getBatch(ID)).status).to.equal(DISPENSED);
    expect((await asPatient.getHistory(ID)).length).to.equal(3);
    expect([...(await asPatient.getAllBatchIds())]).to.deep.equal([ID]);
  });

  it("treats Dispensed as final: no further status change", async function () {
    const { contract, pharmacy } = await loadFixture(dispensedBatchFixture);
    await expect(
      contract.connect(pharmacy).updateStatus(ID, DISPENSED)
    ).to.be.revertedWith("Status can only move forward");
  });

  it("records a breach during shipping and keeps it after delivery", async function () {
    const { contract, manufacturer, distributor, pharmacy } = await loadFixture(deployFixture);

    await contract.connect(manufacturer).registerBatch(ID, DRUG, CID);
    await contract.connect(manufacturer).transferCustody(ID, distributor.address);
    await contract.connect(distributor).updateStatus(ID, SHIPPED);
    await contract.connect(distributor).recordTemperature(ID, 5);
    await contract.connect(distributor).recordTemperature(ID, 12);
    await contract.connect(distributor).recordTemperature(ID, 5);
    await contract.connect(distributor).transferCustody(ID, pharmacy.address);
    await contract.connect(pharmacy).updateStatus(ID, RECEIVED);

    const batch = await contract.getBatch(ID);
    expect(batch.coldChainBreached).to.equal(true);
    expect(batch.currentOwner).to.equal(pharmacy.address);

    const breaches = await contract.queryFilter(contract.filters.ColdChainBreached(ID));
    expect(breaches.map((e) => e.args.temperature)).to.deep.equal([12n]);
  });

  it("tracks several batches independently", async function () {
    const { contract, manufacturer, distributor } = await loadFixture(deployFixture);

    await contract.connect(manufacturer).registerBatch(1, "Insulin", "bafkreione");
    await contract.connect(manufacturer).registerBatch(2, "Vaccine", "bafkreitwo");
    await contract.connect(manufacturer).transferCustody(2, distributor.address);
    await contract.connect(distributor).updateStatus(2, SHIPPED);
    await contract.connect(distributor).recordTemperature(2, 20);

    const one = await contract.getBatch(1);
    const two = await contract.getBatch(2);

    expect(one.currentOwner).to.equal(manufacturer.address);
    expect(one.status).to.equal(CREATED);
    expect(one.coldChainBreached).to.equal(false);

    expect(two.currentOwner).to.equal(distributor.address);
    expect(two.status).to.equal(SHIPPED);
    expect(two.coldChainBreached).to.equal(true);

    expect([...(await contract.getAllBatchIds())]).to.deep.equal([1n, 2n]);
  });
});
