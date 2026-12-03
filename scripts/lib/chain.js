// chain.js
// ---------------------------------------------------------------------------
// Small helper shared by the oracle and IPFS scripts. It builds an ethers
// contract object for PharmaProvenance from settings in the .env file, so the
// scripts can run as plain Node programs (no browser, no MetaMask).
//
// Settings it reads (all optional, see .env.example):
//   RPC_URL            which chain to talk to. Defaults to the local Hardhat node
//                      (http://127.0.0.1:8545). For the shared contract use your
//                      Sepolia RPC URL (falls back to SEPOLIA_RPC_URL if set).
//   CONTRACT_ADDRESS   which contract to use. Defaults to the address saved in
//                      frontend/lib/deployed-address.json (the Sepolia one).
//   ORACLE_PRIVATE_KEY the wallet that sends transactions. Only needed for
//                      writes, for example recordTemperature from the oracle.
// ---------------------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
require("dotenv").config();

const LIB_DIR = path.join(__dirname, "..", "..", "frontend", "lib");

// Batch status values, matching the Status enum in the contract.
const STATUS = ["Created", "Shipped", "Received", "Dispensed"];

function loadAbi() {
  const abiPath = path.join(LIB_DIR, "PharmaProvenanceABI.json");
  const raw = JSON.parse(fs.readFileSync(abiPath, "utf8"));
  // Accept either a bare ABI array or a Hardhat artifact that has an "abi" field.
  return Array.isArray(raw) ? raw : raw.abi;
}

function defaultContractAddress() {
  if (process.env.CONTRACT_ADDRESS) return process.env.CONTRACT_ADDRESS.trim();
  const info = JSON.parse(
    fs.readFileSync(path.join(LIB_DIR, "deployed-address.json"), "utf8")
  );
  return info.address;
}

function rpcUrl() {
  return (
    process.env.RPC_URL ||
    process.env.SEPOLIA_RPC_URL ||
    "http://127.0.0.1:8545"
  ).trim();
}

/**
 * Build a contract object.
 * @param {object} opts
 * @param {boolean} opts.needSigner  true if the caller will send transactions
 * @param {string}  [opts.address]   contract address (defaults as described above)
 * @param {string}  [opts.privateKey] signer key (defaults to ORACLE_PRIVATE_KEY)
 */
function getContract({ needSigner = false, address, privateKey } = {}) {
  const provider = new ethers.JsonRpcProvider(rpcUrl());
  let runner = provider;
  if (needSigner) {
    const key = privateKey || process.env.ORACLE_PRIVATE_KEY;
    if (!key) {
      throw new Error(
        "ORACLE_PRIVATE_KEY is not set in .env. It must be the private key of the " +
          "batch's current owner (for example the distributor while the batch is Shipped)."
      );
    }
    runner = new ethers.Wallet(key.trim(), provider);
  }
  return new ethers.Contract(address || defaultContractAddress(), loadAbi(), runner);
}

module.exports = { getContract, loadAbi, rpcUrl, defaultContractAddress, STATUS };
