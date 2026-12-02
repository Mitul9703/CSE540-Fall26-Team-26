// Assigns the four roles on an already-deployed PharmaProvenance contract.
// Reads the contract address from frontend/lib/deployed-address.json and the role
// addresses from your .env file, then calls the add... functions for each one set.
//
// Run with: npx hardhat run scripts/assignRoles.js --network sepolia

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const infoPath = path.join(__dirname, "..", "frontend", "lib", "deployed-address.json");
  const info = JSON.parse(fs.readFileSync(infoPath, "utf8"));
  console.log("Using contract at:", info.address, "on", info.network);

  const contract = await hre.ethers.getContractAt("PharmaProvenance", info.address);

  const roleSetup = [
    ["MANUFACTURER_ADDRESS", "addManufacturer", "Manufacturer"],
    ["DISTRIBUTOR_ADDRESS", "addDistributor", "Distributor"],
    ["PHARMACY_ADDRESS", "addPharmacy", "Pharmacy"],
    ["REGULATOR_ADDRESS", "addRegulator", "Regulator"],
  ];

  for (const [envKey, fnName, label] of roleSetup) {
    const addr = process.env[envKey];
    if (addr && addr.trim() !== "") {
      const tx = await contract[fnName](addr.trim());
      await tx.wait();
      console.log(`Assigned ${label} role to ${addr.trim()}`);
    } else {
      console.log(`No ${envKey} set, skipping ${label}.`);
    }
  }
  console.log("Done.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
