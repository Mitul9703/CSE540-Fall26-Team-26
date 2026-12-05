# Pharma Provenance

### A blockchain-based pharmaceutical supply-chain provenance system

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

## What is included

This repository contains the Solidity contract, Hardhat tests, deployment and role-assignment scripts, a simulated temperature oracle, IPFS certificate tools, a local certificate API, and a complete React web application under `frontend/`. The web app provides the supply-chain application (one view per role) and a separate wallet-free public verification page. It is built with Vite and Bootstrap and talks to the contract through MetaMask and Ethers.js, reusing the shared browser modules under `frontend/lib/`.

The project can be run and demonstrated locally with Hardhat without deploying to Sepolia or using real funds. The web app also works against the team's existing Sepolia deployment with no setup, since the deployed address is checked into the repo. Deploying your own contract and uploading real certificate files to Pinata are optional and need your own keys.

## Tech Stack and Dependencies

- Solidity: the smart contract language
- OpenZeppelin Contracts: role based access control
- Hardhat: compile, test, and deploy the contract
- React, Vite, and Bootstrap: the web application and its build tooling
- React Router: client-side routing for the app and the public verify page
- Ethers.js: lets the app and scripts talk to the contract
- IPFS through Pinata: off-chain storage of the certificate files
- Node.js and npm: run the tools above
- MetaMask: the browser wallet used to sign in and send transactions
- Ethereum Sepolia test network: a free practice network, no real money

Use Node.js 20 or newer and npm. The contract and tooling dependencies are pinned by the root `package-lock.json`; the web app's dependencies are pinned by `frontend/package-lock.json`.

## Repository Structure

```
.
├── contracts/
│   └── PharmaProvenance.sol          # the smart contract
├── scripts/
│   ├── deploy.js                     # deploys the contract and assigns roles
│   ├── assignRoles.js                # assigns roles on an already-deployed contract
│   ├── grantRole.js                  # grants a single role to one address (no redeploy)
│   ├── oracle.js                     # simulated temperature sensor (oracle)
│   ├── ipfs.js                       # certificate upload to IPFS (Pinata) and tamper check
│   ├── demoFlow.js                   # end-to-end demo of oracle + IPFS on a local chain
│   └── lib/
│       ├── chain.js                  # shared RPC, contract, and signer setup
│       ├── cid.js                    # CID computation and verification helpers
│       └── pinata.js                 # Pinata V3 upload helper
├── samples/
│   └── lab-certificate-sample.txt    # sample (fictional) lab certificate for the demo
├── test/
│   ├── PharmaProvenance.test.js      # contract test suite
│   ├── EdgeCases.test.js             # edge-case contract tests
│   ├── Lifecycle.test.js             # full-lifecycle contract tests
│   ├── Oracle.test.js                # oracle tests
│   ├── Ipfs.test.js                  # IPFS upload / verification tests (offline)
│   └── FrontendLib.test.js           # tests for frontend/lib/ipfs.js and coldchain.js
├── frontend/                         # React + Vite + Bootstrap web application
│   ├── index.html
│   ├── vite.config.js                # dev server on 127.0.0.1:5500 (see note below)
│   ├── package.json
│   ├── .env.example                  # optional frontend settings (RPC, gateway)
│   ├── src/
│   │   ├── main.jsx                   # app entry point
│   │   ├── App.jsx                    # routes: main app + public verify page
│   │   ├── index.css
│   │   ├── context/
│   │   │   └── WalletContext.jsx      # wallet connection and role state
│   │   ├── lib/
│   │   │   └── chain.js               # read-only provider/contract setup
│   │   ├── components/
│   │   │   ├── TopNav.jsx
│   │   │   ├── ui.jsx                 # role badge, status pill, stepper
│   │   │   ├── BatchTable.jsx
│   │   │   ├── RegisterForm.jsx
│   │   │   ├── AdminPanel.jsx         # admin role assignment
│   │   │   ├── BatchActions.jsx       # transfer custody, update status, certify
│   │   │   ├── CertificateCard.jsx    # view and verify the certificate
│   │   │   └── ColdChainCard.jsx      # breach status and temperature readings
│   │   └── pages/
│   │       ├── MainApp.jsx            # connected supply-chain app
│   │       ├── BatchDetail.jsx        # one batch: journey, custody, cert, cold chain
│   │       └── VerifyPage.jsx         # wallet-free public verification page
│   └── lib/                          # shared browser modules (used by the app and tests)
│       ├── wallet.js                  # connects MetaMask and detects the user's role
│       ├── ipfs.js                    # open and verify certificates, upload to Pinata
│       ├── coldchain.js               # list the cold-chain breaches for a batch
│       ├── PharmaProvenanceABI.json   # the contract ABI for the frontend
│       └── deployed-address.json      # written by the deploy script after deploying
├── server/
│   ├── certificate-api.js             # local API for PDF upload and verified retrieval
│   └── certificates.js                # certificate validation and Pinata/IPFS operations
├── certificate-tests/
│   ├── certificates.test.js           # mocked certificate API tests
│   └── pinata.integration.test.js     # optional live Pinata integration test
├── docs/
│   ├── certificate-integration.md     # local API setup, routes, and security notes
│   └── sepolia-test-plan.md           # Sepolia test workflow and precautions
├── .env.example
├── .gitignore
├── hardhat.config.js                 # Hardhat settings (Solidity, Sepolia network, Etherscan verify)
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

## Prerequisites

- Node.js 20 or newer and npm.
- A browser with the MetaMask extension (only needed to use the web app against a deployed contract).
- Optional, only for the online features: a free Sepolia RPC URL (Alchemy or Infura), a funded Sepolia test wallet, and a free Pinata JWT for real certificate uploads.

None of the optional items are needed for the offline local demo or the test suite.

## Quick Start (Local, No Keys Needed)

This runs the whole system on Hardhat's in-memory chain. Nothing touches Sepolia and no keys are required.

1. Clone the repository and enter it.
   ```
   git clone https://github.com/Mitul9703/CSE540-Fall26-Team-26.git
   cd CSE540-Fall26-Team-26
   ```
2. Install the locked dependencies.
   ```
   npm ci
   ```
3. Run the end-to-end demo. It deploys a fresh contract, registers a batch, runs the oracle with an injected breach, certifies the batch, and shows the certificate tamper check.
   ```
   npx hardhat run scripts/demoFlow.js
   ```
4. Run the test suite (contract, oracle, IPFS, and browser modules).
   ```
   npm test
   ```
   The certificate API tests run separately with `npm run test:certificates`.

## Environment Configuration

There are two separate env files. Both are Git-ignored, so you create them from the committed `.example` files. For the offline local demo above you need neither.

### Root `.env` (contract, scripts, and the certificate server)

Create it from the template:
```
cp .env.example .env        # on PowerShell: Copy-Item .env.example .env
```

A filled-in root `.env` looks like this (use test wallets and placeholder keys only):
```
# Sepolia RPC endpoint (free from Alchemy or Infura)
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_KEY

# Deployer wallet private key. This wallet becomes the admin. Test wallet only.
PRIVATE_KEY=0xyour_test_deployer_private_key

# Optional: assign roles automatically at deploy time (public addresses, not keys)
MANUFACTURER_ADDRESS=0x...
DISTRIBUTOR_ADDRESS=0x...
PHARMACY_ADDRESS=0x...
REGULATOR_ADDRESS=0x...

# Optional: verify the deployed contract on Etherscan
ETHERSCAN_API_KEY=your_etherscan_api_key

# Oracle and IPFS CLI settings
RPC_URL=                                  # blank = local Hardhat; set to Sepolia RPC for the shared contract
CONTRACT_ADDRESS=                         # blank = address in frontend/lib/deployed-address.json
ORACLE_PRIVATE_KEY=0xdistributor_test_key # must be the batch's current owner while Shipped
PINATA_JWT=your_pinata_jwt                # only needed to upload real certificate PDFs
PINATA_GATEWAY=                           # optional dedicated gateway; defaults to the public one

# Local certificate API
CERTIFICATE_ALLOWED_ORIGIN=http://127.0.0.1:5500
CERTIFICATE_PORT=3001
```

| Variable | Needed for | Notes |
| --- | --- | --- |
| `SEPOLIA_RPC_URL` | Sepolia deploy scripts | JSON-RPC endpoint for Sepolia. |
| `PRIVATE_KEY` | Deploying a new contract | Test wallet key; its address becomes contract admin. Keep it secret. |
| `MANUFACTURER_ADDRESS`, `DISTRIBUTOR_ADDRESS`, `PHARMACY_ADDRESS`, `REGULATOR_ADDRESS` | Optional role assignment at deploy or via `assignRoles.js` | Public wallet addresses, not private keys. |
| `ETHERSCAN_API_KEY` | Verifying the contract on Etherscan | Optional. Used by `npx hardhat verify`. Free key at https://etherscan.io/myapikey. |
| `RPC_URL` | Oracle/IPFS CLI | Chain RPC for those scripts; blank uses the local Hardhat node. |
| `CONTRACT_ADDRESS` | Oracle/IPFS CLI | Optional override; defaults to `frontend/lib/deployed-address.json`. |
| `ORACLE_PRIVATE_KEY` | Sending oracle readings | Must belong to the batch's current owner (the distributor while Shipped). |
| `PINATA_JWT` | Pinata uploads | Needed only to upload; never put it in browser code or commit it. |
| `PINATA_GATEWAY` | Optional IPFS retrieval | Defaults to `https://gateway.pinata.cloud`. |
| `CERTIFICATE_ALLOWED_ORIGIN`, `CERTIFICATE_PORT` | Local certificate API | Bind the API to the frontend origin and local port. It listens only on `127.0.0.1`. |

### Frontend `frontend/.env` (optional)

The web app runs on a free public Sepolia RPC with no setup, so this file is optional. Create it only to override defaults:
```
cd frontend
cp .env.example .env
```

A filled-in `frontend/.env` looks like this:
```
# Optional: your own Sepolia RPC for reliable breach-history reads
VITE_SEPOLIA_RPC=https://sepolia.infura.io/v3/YOUR_INFURA_KEY

# Optional: dedicated Pinata gateway for the "View certificate" link
VITE_PINATA_GATEWAY=https://gateway.pinata.cloud
```

| Variable | Needed for | Notes |
| --- | --- | --- |
| `VITE_SEPOLIA_RPC` | Reliable breach-history loading | Optional. Defaults to a free public endpoint. If breach history fails to load, set your own free Alchemy or Infura Sepolia URL, which handles event-log queries reliably. |
| `VITE_PINATA_GATEWAY` | The "View certificate" link | Optional. Defaults to the public Pinata gateway. |

Never commit an RPC URL that contains your private API key. The real `.env` files stay out of Git.

## Connecting MetaMask to Sepolia

The web app uses MetaMask as your identity and to sign transactions. Set it up once:

1. Install the MetaMask extension from https://metamask.io and create or import a wallet.
2. Switch the network to Sepolia. Open the network dropdown, enable "Show test networks" if needed, and pick Sepolia. If it is not listed, add it manually with a Sepolia RPC URL and chain ID `11155111`.
3. Get free Sepolia test ETH from a faucet (for example https://sepoliafaucet.com or the Alchemy/Infura faucets) so your wallet can pay gas.
4. To act as a specific role, either import that role's test wallet into MetaMask using its private key, or have the admin grant your current address that role (see the workflow below).
5. Open the app at `http://127.0.0.1:5500`, click Connect, and approve the connection in MetaMask. The app reads your wallet's role from the contract and shows only the actions that role can take.

## Running the Web App (Frontend)

The web app lives in `frontend/`. By default it reads from the team's deployed Sepolia contract (the address in `frontend/lib/deployed-address.json`), so you can run it without deploying anything.

1. Install the web app's dependencies (separate from the root `npm ci`).
   ```
   cd frontend
   npm install
   ```
2. Start the dev server. It runs on `http://127.0.0.1:5500` on purpose (see the note below).
   ```
   npm run dev
   ```
3. Open `http://127.0.0.1:5500` in a browser with MetaMask set to Sepolia.

For certificate upload and the "Check authenticity" button to work, also start the local certificate API from the repository root in a second terminal. It holds the Pinata key and never exposes it to the browser.
```
npm run certificates:serve
```

Note on the port: the dev server is fixed to `127.0.0.1:5500` because the certificate API only accepts requests from the origin in `CERTIFICATE_ALLOWED_ORIGIN`, which defaults to `http://127.0.0.1:5500`. Keeping the same port means certificate upload and verify work with no extra setup.

To build a production bundle:
```
cd frontend
npm run build      # outputs static files to frontend/dist
npm run preview    # serve the production build locally on 127.0.0.1:5500
```

## Using the System: End-to-End Workflow

This is the full lifecycle of a batch using the web app, from role setup to public verification. The contract is already deployed on Sepolia, so each person only needs MetaMask on Sepolia and a little test ETH. For the demo, the app and the certificate server should both be running (see above).

1. Admin assigns roles. Connect with the admin wallet (the one that deployed the contract). Open the Admin panel and grant the Manufacturer, Distributor, Pharmacy, and Regulator roles to the wallet addresses that will play those parts. You can also do this from the command line:
   ```
   GRANT_ADDRESS=0xWALLET GRANT_ROLE=manufacturer npx hardhat run scripts/grantRole.js --network sepolia
   ```
   (`GRANT_ROLE` is one of: manufacturer, distributor, pharmacy, regulator.)
2. Manufacturer registers a batch. Switch MetaMask to the manufacturer wallet. In the Register form, enter a batch ID and drug name, choose the lab certificate PDF, and submit. The certificate is uploaded to IPFS through the local server and only its CID is stored on-chain. Confirm the transaction in MetaMask.
3. Manufacturer ships and hands off. On the batch page, advance the status to Shipped and transfer custody to the distributor's address.
4. Distributor runs the temperature oracle. With the distributor wallet as the current owner, record temperatures while the batch is Shipped. To demonstrate a cold-chain breach, inject an out-of-range reading:
   ```
   npm run oracle -- --batch <id> --readings 8 --interval 3 --breach-at 5 --breach-temp 15
   ```
   A reading outside the safe 2 to 8 C range permanently flags the batch and emits `ColdChainBreached`. The batch page shows the breach, and the individual readings load when you click to fetch them.
5. Regulator certifies the batch. Switch to the regulator wallet and click Certify on the batch. A batch can only be certified once.
6. Distributor delivers to the pharmacy. Transfer custody to the pharmacy wallet. The pharmacy then marks the batch Received and later Dispensed.
7. Anyone verifies. Open the public verify page (no wallet needed), enter the batch ID or open a `?batch=<id>` link suitable for a QR code, and confirm the batch's journey, its cold-chain status, and that the certificate is authentic.

## Deploying Your Own Contract to Sepolia

You do not need to deploy to use the app, since a shared deployment is already checked in. Deploy only if you want your own instance.

1. Fill in the root `.env` with `SEPOLIA_RPC_URL` and `PRIVATE_KEY` for a Sepolia test wallet. The deployer becomes the admin. Add the role addresses if you want them assigned automatically.
2. Deploy.
   ```
   npm run deploy:sepolia
   ```
   The script prints the deployed address and writes it, the network, and the admin address to `frontend/lib/deployed-address.json`. The browser modules import this file, so the app picks up the new address automatically. Do not edit `wallet.js` to change the address.
3. Assign roles if you did not do it at deploy time.
   ```
   npx hardhat run scripts/assignRoles.js --network sepolia
   ```
   Only the admin wallet can assign roles, and Sepolia transactions need test ETH.
4. Optionally verify the contract on Sepolia Etherscan so its source and method names are public. Set `ETHERSCAN_API_KEY` in `.env` and run:
   ```
   npx hardhat verify --network sepolia <contract-address>
   ```

## Compile and Test

```
npx hardhat compile            # compile the contract
npx hardhat test               # contract, oracle, IPFS, and browser-module tests
npm run test:certificates      # certificate API unit tests
```

The tests cover the main flow and the failure cases: wrong role, bad input, and bad order (for example moving status backward or certifying twice).

## Temperature Oracle and IPFS Certificates (Command Line)

These two off-chain parts feed the contract. Both are plain Node.js scripts that read their settings from the root `.env`.

### Quick demo on a local chain (no keys needed)

```
# terminal 1
npx hardhat node
# terminal 2
npm run demo:local
```

`scripts/demoFlow.js` deploys a fresh contract on the local chain, assigns the four roles to local test accounts, computes the CID of `samples/lab-certificate-sample.txt` (or uploads it to Pinata if `PINATA_JWT` is set), registers the batch, ships it, runs the sensor with one injected 15 C reading, certifies it, and shows that the original certificate verifies while an edited copy is detected as tampered.

### IPFS certificate storage (`scripts/ipfs.js`)

The lab certificate file stays off-chain on IPFS. Only its content identifier (CID) goes on-chain as `certificateHash`. A CID is a SHA-256 based fingerprint of the file's bytes, so changing even one byte gives a different CID. We compute CIDv1 with raw leaves locally, and the Pinata upload checks that Pinata returns the same CID.

```
npm run ipfs -- cid samples/lab-certificate-sample.txt        # compute the CID offline
npm run ipfs -- upload path/to/certificate.pdf                 # pin to Pinata (needs PINATA_JWT), prints the CID
npm run ipfs -- verify 1001                                    # download batch 1001's certificate by its on-chain CID and check it
npm run ipfs -- verify 1001 path/to/copy.pdf                   # check a copy someone gave you against the chain
npm run ipfs -- download <cid> out.pdf                         # save a certificate from IPFS
```

Verification always recomputes the CID on your own machine and compares it with the value stored on-chain, so a broken or dishonest gateway cannot produce a false "valid". `verify` exits with code 0 when valid and 2 when tampered.

### Simulated temperature oracle (`scripts/oracle.js`)

Stands in for an IoT sensor on a refrigerated truck. While a batch is Shipped it calls `recordTemperature(id, temperatureCelsius)` on a timer. Normal readings are whole numbers from 3 to 7 C, inside the safe 2 to 8 C range. Inject an out-of-range reading to trigger a breach.

```
npm run oracle -- --batch 1001                                       # 10 readings, every 5 s
npm run oracle -- --batch 1001 --readings 8 --interval 3 --breach-at 5 --breach-temp 15
```

| Option | Meaning | Default |
| --- | --- | --- |
| `--batch <id>` | batch to monitor | required |
| `--readings <n>` | number of readings, `0` = run until Ctrl+C | 10 |
| `--interval <sec>` | seconds between readings | 5 |
| `--breach-at <n>` | make reading number n out of range | none |
| `--breach-temp <C>` | temperature of the injected reading | 15 |
| `--any-status` | allow batches that are not Shipped | off |

Only the batch's current owner may call `recordTemperature`, so `ORACLE_PRIVATE_KEY` must be that wallet's key (the distributor during shipping). The script checks that the batch exists, that the wallet is its current owner, and that it is Shipped, and stops with a clear message otherwise. On Sepolia the wallet also needs a little test ETH, because every reading is a transaction. For the shared Sepolia contract, set `RPC_URL` to your Sepolia RPC URL and leave `CONTRACT_ADDRESS` blank.

## Browser Integration Modules (`frontend/lib/`)

The files in `frontend/lib/` are the shared browser modules that the React app uses, kept separate so the Node test suite can load them too. `wallet.js` connects MetaMask, reads the selected wallet's role through `getRoleOf`, and returns a contract object. `ipfs.js` uploads certificates through the local certificate API and verifies retrieved or user-selected copies. `coldchain.js` reads cold-chain breach events. The React app in `frontend/src/` imports these modules; they are also exercised directly by the tests.

- The certificate check uses the local API to retrieve and verify the file. `verifyCertificateFile` checks a local copy offline: small files use browser SHA-256 and larger files load `ipfs-unixfs-importer` from a CDN.
- Normal in-range readings are not logged on-chain (to keep each reading cheap), so `getColdChainAlerts` returns the list of breaches, not a full temperature chart.
- Event searches start at the contract's deployment block. For the shared Sepolia contract it is built in (block 12253747); for other deployments pass `{ fromBlock }`.
- See [the certificate integration guide](docs/certificate-integration.md) for API endpoints, examples, and tests.

## Repository link

Public repository: <https://github.com/Mitul9703/CSE540-Fall26-Team-26>
