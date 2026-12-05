// Grants a role to one wallet address on the already-deployed contract.
// No redeploy needed. Only the admin (the deploying account) can run this.
//
// Usage (one line, fill in the address and role):
//   GRANT_ADDRESS=0xWALLET GRANT_ROLE=manufacturer npx hardhat run scripts/grantRole.js --network sepolia
//
// GRANT_ROLE is one of: manufacturer, distributor, pharmacy, regulator

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const address = process.env.GRANT_ADDRESS;
  const role = (process.env.GRANT_ROLE || "").toLowerCase();
  if (!address) throw new Error("Set GRANT_ADDRESS to the wallet address.");

  const fnByRole = {
    manufacturer: "addManufacturer",
    distributor: "addDistributor",
    pharmacy: "addPharmacy",
    regulator: "addRegulator",
  };
  const fn = fnByRole[role];
  if (!fn) throw new Error("Set GRANT_ROLE to one of: manufacturer, distributor, pharmacy, regulator");

  const info = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "frontend", "lib", "deployed-address.json"), "utf8")
  );
  const contract = await hre.ethers.getContractAt("PharmaProvenance", info.address);

  const tx = await contract[fn](address);
  await tx.wait();
  console.log(`Granted ${role} role to ${address} on contract ${info.address}`);
  console.log("Role of that address now:", await contract.getRoleOf(address));
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
