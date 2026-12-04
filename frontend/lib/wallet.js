// wallet.js
// ---------------------------------------------------------------------------
// This module handles "how each role signs in" for the PharmaProvenance dApp.
// It connects the user's MetaMask wallet, works out which role the connected
// wallet has, and gives back a contract object the frontend can call.
//
// This is the piece the smart contract and wallet team hands to the frontend.
// The frontend (the pages the user sees) imports these functions and uses them.
//
// Uses ethers v6, loaded here from a CDN. If the frontend uses a bundler
// (like with React and npm), change the ethers import line to:  import { ethers } from "ethers";
// ---------------------------------------------------------------------------

// This project's React frontend bundles ethers from npm, so we import it by
// name. (If you ever use these helpers in a plain HTML page with no bundler,
// switch this line back to the CDN build:
//   import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.2/+esm";)
import { ethers } from "ethers";

// Paste the deployed contract address here after you deploy to Sepolia.
// (The deploy script also writes it to deployed-address.json, so you can read it
// from there instead if you prefer.)
export const CONTRACT_ADDRESS = "0xe1cd4eAC091FA830Dc6F3afDBc0C33468BBe9583";

// Load the contract ABI once and remember it, so we do not fetch it every time.
let _abiCache = null;
async function loadAbi() {
  if (_abiCache) return _abiCache;
  const response = await fetch(new URL("./PharmaProvenanceABI.json", import.meta.url));
  if (!response.ok) {
    throw new Error("Could not load the contract ABI (PharmaProvenanceABI.json).");
  }
  _abiCache = await response.json();
  return _abiCache;
}

// Connect MetaMask and return the provider, signer, and the user's address.
// Throws a clear error if MetaMask is not installed.
export async function connectWallet() {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error("MetaMask is not installed. Please install it to use this app.");
  }
  // Ask MetaMask to connect and show the account picker if needed.
  await window.ethereum.request({ method: "eth_requestAccounts" });

  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  return { provider, signer, address };
}

// Build a contract object connected to the given signer (for sending
// transactions) or provider (for read-only calls).
export async function getContract(signerOrProvider, contractAddress = CONTRACT_ADDRESS) {
  const abi = await loadAbi();
  return new ethers.Contract(contractAddress, abi, signerOrProvider);
}

// Work out the role of a wallet address by asking the contract.
// Returns one of: "Admin", "Manufacturer", "Distributor", "Pharmacy",
// "Regulator", or "None". The frontend uses this to decide which actions to show.
export async function getRole(signerOrProvider, address, contractAddress = CONTRACT_ADDRESS) {
  const contract = await getContract(signerOrProvider, contractAddress);
  return await contract.getRoleOf(address);
}

// A convenience function that does the whole sign-in step in one call:
// connects the wallet, then reports the address, the role, and a ready contract.
export async function signIn(contractAddress = CONTRACT_ADDRESS) {
  const { provider, signer, address } = await connectWallet();
  const contract = await getContract(signer, contractAddress);
  const role = await contract.getRoleOf(address);
  return { provider, signer, address, role, contract };
}

// Let the frontend react when the user switches accounts in MetaMask.
// Pass a callback that receives the new address (or null if disconnected).
export function onAccountChange(callback) {
  if (typeof window !== "undefined" && window.ethereum) {
    window.ethereum.on("accountsChanged", (accounts) => {
      callback(accounts && accounts.length > 0 ? accounts[0] : null);
    });
  }
}
