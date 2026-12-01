// Deploys the PharmaProvenance contract and, if role addresses are provided,
// assigns the four roles right after deployment.
//
// Run locally:   npx hardhat run scripts/deploy.js
// Run on Sepolia: npx hardhat run scripts/deploy.js --network sepolia
//
// To also assign roles during deploy, set these in your .env file (all optional):
//   MANUFACTURER_ADDRESS, DISTRIBUTOR_ADDRESS, PHARMACY_ADDRESS, REGULATOR_ADDRESS
// If an address is not set, that role is skipped and can be assigned later by the
// admin using the addManufacturer / addDistributor / addPharmacy / addRegulator
// functions.

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);

  // Deploy the contract. The deployer becomes the admin.
  const Factory = await hre.ethers.getContractFactory("PharmaProvenance");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  console.log("PharmaProvenance deployed to:", address);

  // Assign roles if their addresses were provided in .env.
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
      console.log(`No ${envKey} set, skipping ${label} role (assign it later).`);
    }
  }

  // Save the deployed address and network so the frontend can read it.
  const info = {
    network: hre.network.name,
    address: address,
    admin: deployer.address,
    deployedAt: new Date().toISOString(),
  };
  const outDir = path.join(__dirname, "..", "frontend", "lib");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "deployed-address.json"),
    JSON.stringify(info, null, 2)
  );
  console.log("Saved deployment info to frontend/lib/deployed-address.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
