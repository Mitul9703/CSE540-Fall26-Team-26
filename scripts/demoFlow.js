// demoFlow.js
// ---------------------------------------------------------------------------
// End-to-end demo of the oracle and IPFS parts on a LOCAL Hardhat chain.
// It runs the whole story for one batch, using the pre-funded local accounts
// as the four stakeholders:
//
//   1. deploy a fresh PharmaProvenance contract and assign roles
//   2. compute (and, if PINATA_JWT is set, upload) the lab certificate CID
//   3. manufacturer registers the batch with that CID as certificateHash
//   4. manufacturer hands custody to the distributor
//   5. distributor marks it Shipped and the simulated sensor sends readings,
//      with one injected 15 C reading that flags the batch
//   6. regulator certifies; the certificate is verified against the chain,
//      and a tampered copy is shown to fail the check
//
// Run:
//   terminal 1:  npx hardhat node
//   terminal 2:  npx hardhat run scripts/demoFlow.js --network localhost
// (Without --network localhost it runs on Hardhat's in-memory chain.)
//
// Optional env vars: CERT_FILE (certificate to use, default
// samples/lab-certificate-sample.txt), BATCH_ID (default 1001),
// DEMO_NO_BREACH=1 (skip the injected breach), PINATA_JWT (real upload).
// ---------------------------------------------------------------------------

const hre = require("hardhat");
const path = require("path");
const fs = require("fs");
const { runOracle } = require("./oracle");
const ipfs = require("./ipfs");

async function main() {
  const { ethers } = hre;
  const [admin, manufacturer, distributor, pharmacy, regulator] = await ethers.getSigners();

  const certFile =
    process.env.CERT_FILE || path.join(__dirname, "..", "samples", "lab-certificate-sample.txt");
  const batchId = BigInt(process.env.BATCH_ID || 1001);
  const injectBreach = !process.env.DEMO_NO_BREACH;

  console.log("== 1. Deploy and assign roles ==");
  const contract = await (await ethers.getContractFactory("PharmaProvenance")).deploy();
  await contract.waitForDeployment();
  console.log("Contract:", await contract.getAddress());
  await (await contract.addManufacturer(manufacturer.address)).wait();
  await (await contract.addDistributor(distributor.address)).wait();
  await (await contract.addPharmacy(pharmacy.address)).wait();
  await (await contract.addRegulator(regulator.address)).wait();

  console.log("\n== 2. Lab certificate -> IPFS CID ==");
  let cid;
  if (process.env.PINATA_JWT) {
    ({ cid } = await ipfs.uploadCertificate(certFile));
    console.log("Uploaded to Pinata. CID:", cid);
  } else {
    cid = await ipfs.computeFileCid(certFile);
    console.log("PINATA_JWT not set, computed the CID offline:", cid);
  }

  console.log("\n== 3. Manufacturer registers the batch ==");
  await (await contract.connect(manufacturer).registerBatch(batchId, "Insulin Glargine 100U/mL", cid)).wait();
  console.log(`Batch ${batchId} registered with certificateHash ${cid}`);

  console.log("\n== 4. Custody: manufacturer -> distributor ==");
  await (await contract.connect(manufacturer).transferCustody(batchId, distributor.address)).wait();

  console.log("\n== 5. Distributor ships; simulated sensor reports ==");
  await (await contract.connect(distributor).updateStatus(batchId, 1)).wait(); // Shipped
  await runOracle({
    contract: contract.connect(distributor),
    batchId,
    readings: 5,
    intervalMs: 500,
    breachAt: injectBreach ? 4 : undefined,
    breachTemp: 15,
  });

  console.log("\n== 6. Regulator certifies; certificate check ==");
  await (await contract.connect(regulator).certifyBatch(batchId)).wait();
  const good = await ipfs.verifyBatchCertificate(contract, batchId, { filePath: certFile });
  console.log(`Original certificate: ${good.valid ? "VALID" : "TAMPERED"} (${good.computedCid})`);

  const tampered = Buffer.concat([fs.readFileSync(certFile), Buffer.from("\nResult: PASS (edited)")]);
  const bad = await ipfs.verifyBytes(tampered, good.onChainCid);
  console.log(`Edited certificate:   ${bad.valid ? "VALID" : "TAMPERED"} (${bad.computedCid})`);

  const b = await contract.getBatch(batchId);
  console.log("\nFinal on-chain record:");
  console.log({
    id: b.id.toString(),
    drugName: b.drugName,
    currentOwner: b.currentOwner,
    status: ["Created", "Shipped", "Received", "Dispensed"][Number(b.status)],
    certified: b.certified,
    coldChainBreached: b.coldChainBreached,
    certificateHash: b.certificateHash,
    history: [...(await contract.getHistory(batchId))],
  });
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
