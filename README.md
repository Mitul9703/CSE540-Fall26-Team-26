# CSE540-Fall26-Team-26

# A Blockchain-Based Pharmaceutical Supply Chain Provenance System

CSE 540: Engineering Blockchain Application, Team 26

## Team Members
- Advait Kankati
- Hui Yu Teng
- Mitul Krishna Balamurugan
- Mukund Giridhar
- Skandarsini Ramagiri Ramesh

## Project Description

This project tracks a medicine batch from the manufacturer all the way to the patient and keeps the whole history of that process on the blockchain so that no single company can fake it or quietly change it.

Medicines usually pass through many organizations before they reach a patient such as manufacturers, distributors, and pharmacies. Each of those companies keep their own logs so there is no single history that everyone trusts. This makes it hard to catch fake medicines, trace what happened, or even know if a shipment went outside the safe temperature range along the way, since a spoiled batch can still look normal.

To solve this problem, our solution uses a smart contract on Ethereum to give every organization one shared record that no single party controls. It logs each handoff, lets a regulator certify a batch, flags any batch that goes outside the safe temperature range during shipping, and stores a hash of each lab certificate while the actual file stays off-chain.

## Tech Stack and Dependencies

- Solidity - the smart contract language
- OpenZeppelin Contracts - for role based access control
- Hardhat - to compile, test, and deploy the contract
- Ethers.js - lets the frontend talk to the contract
- IPFS through Pinata - for off-chain storage of the certificate files
- Node.js and npm - to run the tools above
- MetaMask - the wallet used to sign in and send transactions
- Ethereum Sepolia test network - a free practice network, no real money

## Repository Structure

```
.
├── contracts/
│   └── PharmaProvenance.sol          # the smart contract
├── scripts/
│   └── deploy.js                     # deploys the contract and assigns roles
├── test/
│   └── PharmaProvenance.test.js      # full test suite
├── frontend/
│   └── lib/
│       ├── wallet.js                 # connects MetaMask and detects the user's role
│       ├── PharmaProvenanceABI.json  # the contract ABI for the frontend
│       └── deployed-address.json     # written by the deploy script after deploying
├── .env.example
├── .gitignore
├── hardhat.config.js                 # Hardhat settings (Solidity version, Sepolia network)
├── package.json                      # project dependencies
└── README.md
```

## Smart Contract Overview

The main contract is `PharmaProvenance.sol`. It has:

- Five roles: Manufacturer, Distributor, Pharmacy, Regulator, and Patient/Public. The patient or public can only read the data and does not need a role.
- A Batch record that holds the batch ID, drug name, current owner, status, certified flag, temperature breach flag, and the certificate hash.
- Five events that make a permanent log: `BatchRegistered`, `CustodyTransferred`, `StatusUpdated`, `BatchCertified`, and `ColdChainBreached`.
- Action functions: `registerBatch`, `transferCustody`, `updateStatus`, `certifyBatch`, and `recordTemperature`.
- Admin helper functions to assign roles: `addManufacturer`, `addDistributor`, `addPharmacy`, `addRegulator`.
- Read functions: `getBatch`, `getHistory`, `getAllBatchIds`, and `getRoleOf`.

The contract checks the caller's role or ownership before every action, and it validates its inputs (no empty names, no duplicate or zero batch IDs, no zero address, and status can only move forward). Roles are handled with OpenZeppelin's AccessControl library. We use it only for the role bookkeeping. The rest of the supply chain logic is written by us.

## Setup Instructions

You will need Node.js and npm installed, plus the MetaMask browser extension.

1. Clone this repository.
   ```
   git clone https://github.com/Mitul9703/CSE540-Fall26-Team-26
   cd CSE540-Fall26-Team-26
   ```
2. Install the dependencies. This reads package.json and installs Hardhat, OpenZeppelin, and the other tools.
   ```
   npm install
   ```
3. Set up your environment file. Copy `.env.example` to a new file called `.env` and fill in your Sepolia RPC URL and a test wallet private key. The `.env` file is ignored by git, so your secrets are never uploaded.
   ```
   cp .env.example .env
   ```

## Compile and Test

1. Compile the contract.
   ```
   npx hardhat compile
   ```
2. Run the tests. These cover the main flow and the failure cases (wrong role, bad input, bad order).
   ```
   npx hardhat test
   ```

## How to Deploy

1. Deploy to the Sepolia test network.
   ```
   npx hardhat run scripts/deploy.js --network sepolia
   ```
   The deployer wallet becomes the admin. If you set `MANUFACTURER_ADDRESS`, `DISTRIBUTOR_ADDRESS`, `PHARMACY_ADDRESS`, and `REGULATOR_ADDRESS` in your `.env` file, the script also assigns those roles during deployment. If you leave them out, the admin can assign roles later by calling the `add...` functions.
2. The script prints the deployed contract address and saves it to `frontend/lib/deployed-address.json`.
3. Paste that address into `frontend/lib/wallet.js` (the `CONTRACT_ADDRESS` value) so the frontend knows where the contract lives.

## How the Frontend Signs In

The file `frontend/lib/wallet.js` handles signing in. It connects the user's MetaMask wallet, reads which role that wallet has by calling `getRoleOf`, and returns a ready contract object. The frontend uses the returned role to decide which actions to show. For example, a Manufacturer sees the register button, while a Patient only sees the read-only view.

## Status

The smart contract, its tests, the deploy script, and the wallet sign-in module are complete. The frontend pages, the simulated temperature oracle script, and the IPFS certificate upload are being built by the rest of the team.
