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

The project can be run and demonstrated locally with Hardhat without deploying to Sepolia or using real funds. Sepolia deployment and Pinata uploads are optional integrations that require your own test-network RPC endpoint or Pinata JWT. The checked-in deployment file already points to the team's existing Sepolia contract, so the web app can be run against it without deploying anything yourself.

## Tech Stack and Dependencies

- Solidity - the smart contract language
- OpenZeppelin Contracts - for role based access control
- Hardhat - to compile, test, and deploy the contract
- React, Vite, and Bootstrap - the web application and its build tooling
- React Router - client-side routing for the app and the public verify page
- Ethers.js - lets the app talk to the contract
- IPFS through Pinata - for off-chain storage of the certificate files
- Node.js and npm - to run the tools above
- MetaMask - the wallet used to sign in and send transactions
- Ethereum Sepolia test network - a free practice network, no real money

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

## Setup and quick start

For the local demo, you only need Node.js 20+ and npm. MetaMask is only needed when interacting with a deployed contract from the web app. A Sepolia RPC URL, wallet private key, and Pinata JWT are not required for the offline local demo or test suite.

1. Clone the repository and enter its directory.
   ```
   git clone https://github.com/Mitul9703/CSE540-Fall26-Team-26.git
   cd CSE540-Fall26-Team-26
   ```
2. Install the locked dependencies.
   ```
   npm ci
   ```
3. Run the local end-to-end demo on Hardhat's temporary in-memory chain. It deploys a fresh contract, runs the batch workflow, exercises the oracle, and demonstrates certificate integrity checking. It does not send transactions to Sepolia. If `PINATA_JWT` is set, the demo uploads the sample certificate to Pinata; leave it unset to compute the CID offline.
   ```
   npx hardhat run scripts/demoFlow.js
   ```
4. Run the contract, oracle, IPFS, and browser-module tests.
   ```
   npm test
   ```

The optional certificate API tests are run separately with `npm run test:certificates`. The live Pinata integration test (`npm run test:certificates:live`) uses the configured Pinata JWT and performs a real upload; it is not part of the offline test command.

## Running the Web App (Frontend)

The web app lives in `frontend/` and is a React single-page application built with Vite and Bootstrap. After you connect MetaMask, it reads your wallet's role from the contract and shows only the actions that role is allowed to take (register, transfer, update status, certify, or assign roles). It also has a separate public verify page that needs no wallet or account.

By default the app reads from the team's deployed Sepolia contract (the address in `frontend/lib/deployed-address.json`), so you can run it without deploying anything yourself. Make sure MetaMask is set to the Sepolia network.

1. Install the web app's dependencies. This is a separate install from the root `npm ci`.
   ```
   cd frontend
   npm install
   ```
2. Start the dev server. It runs on `http://127.0.0.1:5500` on purpose (see note below).
   ```
   npm run dev
   ```
3. Open `http://127.0.0.1:5500` in a browser that has the MetaMask extension.

For certificate upload and the "Check authenticity" button to work, also start the local certificate API from the repository root in a second terminal. It holds the Pinata key and never exposes it to the browser.
```
npm run certificates:serve
```

Note on the port: the dev server is fixed to `127.0.0.1:5500` because the certificate API only accepts requests from the origin set in `CERTIFICATE_ALLOWED_ORIGIN`, which defaults to `http://127.0.0.1:5500`. Keeping the same port means certificate upload and verify work with no extra setup.

### Frontend configuration (optional)

The app runs on a free public Sepolia RPC with no setup, so `frontend/.env` is optional. Copy `frontend/.env.example` to `frontend/.env` only if you want to override the defaults.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `VITE_SEPOLIA_RPC` | Reliable breach-history loading | Optional. The app defaults to a free public endpoint. If the breach history ever fails to load, set your own free Alchemy or Infura Sepolia URL here, which handles event-log queries reliably. |
| `VITE_PINATA_GATEWAY` | The "View certificate" link | Optional. Defaults to the public Pinata gateway. Set a dedicated gateway if your certificates are pinned to one. |

The real `frontend/.env` is Git-ignored. Never commit an RPC URL that contains your private API key; the example file uses a placeholder.

### Build for production

```
cd frontend
npm run build      # outputs static files to frontend/dist
npm run preview    # serve the production build locally on 127.0.0.1:5500
```

### Environment configuration (contract, scripts, and services)

Copy `.env.example` to `.env` only when configuring the Sepolia deployment, oracle, Pinata, or Etherscan verification. The real `.env` is Git-ignored and must remain private. On PowerShell use `Copy-Item .env.example .env`; on macOS/Linux use `cp .env.example .env`.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `SEPOLIA_RPC_URL` | Sepolia deploy scripts | JSON-RPC endpoint for Sepolia. |
| `PRIVATE_KEY` | Deploying a new contract | Test wallet key; its address becomes contract admin. Keep it secret. |
| `MANUFACTURER_ADDRESS`, `DISTRIBUTOR_ADDRESS`, `PHARMACY_ADDRESS`, `REGULATOR_ADDRESS` | Optional role assignment at deployment or via `assignRoles.js` | Public wallet addresses, not private keys. |
| `RPC_URL` | Oracle/IPFS CLI operations | Chain RPC for these scripts; defaults to `SEPOLIA_RPC_URL` or the local Hardhat endpoint as documented in `.env.example`. |
| `CONTRACT_ADDRESS` | Oracle/IPFS CLI operations | Optional override; defaults to `frontend/lib/deployed-address.json`. |
| `ORACLE_PRIVATE_KEY` | Sending oracle readings | Must belong to the batch's current owner. Use a test wallet only. |
| `PINATA_JWT` | Pinata uploads | Needed only when uploading; never put it in browser code or commit it. |
| `PINATA_GATEWAY` | Optional IPFS retrieval setting | Defaults to `https://gateway.pinata.cloud`. |
| `CERTIFICATE_ALLOWED_ORIGIN`, `CERTIFICATE_PORT` | Local certificate API | Bind the browser integration to the expected origin and local API port. The API listens only on `127.0.0.1`. |
| `ETHERSCAN_API_KEY` | Verifying the contract on Etherscan | Optional. Used by `hardhat.config.js` for `npx hardhat verify`. Get a free key at https://etherscan.io/myapikey. |

Run `npm test` and the local demo before configuring external services. Never use a production wallet key or real funds for this course project.

## Compile and Test

1. Compile the contract.
   ```
   npx hardhat compile
   ```
2. Run the tests. These cover the main flow and the failure cases (wrong role, bad input, bad order).
   ```
   npx hardhat test
   ```
3. Run the certificate API's isolated unit tests.
   ```
   npm run test:certificates
   ```

## How to Deploy

1. Copy `.env.example` to `.env` and set `SEPOLIA_RPC_URL` and `PRIVATE_KEY` for a Sepolia test wallet. Add role wallet addresses if you want them assigned automatically. The deployer becomes the admin.
2. Deploy to the Sepolia test network.
   ```
   npm run deploy:sepolia
   ```
   The script prints the deployed contract address and writes it, the network, and the admin address to `frontend/lib/deployed-address.json`. Browser modules import this deployment file; do not edit `wallet.js` to change the address.
3. If you did not provide role addresses at deployment, set the appropriate public addresses in `.env` and run:
   ```
   npx hardhat run scripts/assignRoles.js --network sepolia
   ```
   You can also grant a single role to one address without a redeploy:
   ```
   GRANT_ADDRESS=0xWALLET GRANT_ROLE=manufacturer npx hardhat run scripts/grantRole.js --network sepolia
   ```
   Only the admin wallet can assign roles. Transactions on Sepolia require Sepolia test ETH. The checked-in deployment file points to the team's existing Sepolia contract; avoid running the deploy command unless you intend to create a new deployment and update that file.
4. (Optional) Verify the deployed contract on Sepolia Etherscan so its source and method names are public. Set `ETHERSCAN_API_KEY` in `.env` and run:
   ```
   npx hardhat verify --network sepolia <contract-address>
   ```

## Temperature Oracle and IPFS Certificates

These two off-chain parts feed the contract. Both are plain Node.js scripts that read their settings from `.env` (see the "Oracle and IPFS scripts" block in `.env.example`).

### Quick demo on a local chain (no keys needed)

```
# terminal 1
npx hardhat node
# terminal 2
npm run demo:local
```

`scripts/demoFlow.js` deploys a fresh contract on the local chain, assigns the four roles to local test accounts, computes the CID of `samples/lab-certificate-sample.txt` (or uploads it to Pinata if `PINATA_JWT` is set), registers the batch with that CID, hands it to the distributor, marks it Shipped, runs the simulated sensor with one injected 15 C reading, has the regulator certify it, and finally shows that the original certificate verifies while an edited copy is detected as tampered.

### IPFS certificate storage (`scripts/ipfs.js`)

The lab certificate file stays off-chain on IPFS. Only its content identifier (CID) goes on-chain as `certificateHash`. A CID is a SHA-256 based fingerprint of the file's bytes, so changing even one byte gives a different CID. We compute CIDv1 with raw leaves locally, and the Pinata V3 upload checks that Pinata returns the same CID.

```
npm run ipfs -- cid samples/lab-certificate-sample.txt        # compute the CID offline
npm run ipfs -- upload path/to/certificate.pdf                 # pin to Pinata (needs PINATA_JWT), prints the CID
npm run ipfs -- verify 1001                                    # download batch 1001's certificate by its on-chain CID and check it
npm run ipfs -- verify 1001 path/to/copy.pdf                   # check a copy someone gave you against the chain
npm run ipfs -- download <cid> out.pdf                         # save a certificate from IPFS
```

Verification always recomputes the CID on your own machine and compares it with the value stored on-chain. It never trusts the gateway's answer, so a broken or dishonest gateway cannot produce a false "valid". `verify` exits with code 0 when valid and 2 when tampered.

Upload flow: run `upload`, then pass the printed CID as the third argument of `registerBatch(id, drugName, certificateHash)` (from the frontend or a script). The upload step also checks that the CID Pinata returns is the same one computed locally before you use it.

### Simulated temperature oracle (`scripts/oracle.js`)

Stands in for an IoT sensor on a refrigerated truck. While a batch is Shipped it calls `recordTemperature(id, temperatureCelsius)` on a timer. Normal readings are whole numbers from 3 to 7 C, inside the safe 2 to 8 C range. You can inject an out-of-range reading to trigger a breach: the contract then sets `coldChainBreached = true` permanently and emits `ColdChainBreached`.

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

Only the batch's current owner may call `recordTemperature`, so `ORACLE_PRIVATE_KEY` must be that wallet's key (the distributor during shipping). Before sending anything the script checks that the batch exists, that the wallet is its current owner, and that it is Shipped, and stops with a clear message otherwise. On Sepolia the wallet also needs a little test ETH, because every reading is a transaction.

For the shared Sepolia contract, set `RPC_URL` to your Sepolia RPC URL and leave `CONTRACT_ADDRESS` blank (the address in `frontend/lib/deployed-address.json` is used). For a local chain, leave `RPC_URL` blank and set `CONTRACT_ADDRESS` to the local deployment.

## Browser Integration Modules (`frontend/lib/`)

The files in `frontend/lib/` are the shared browser modules that the React app uses, kept separate so the Node test suite can load them too. `wallet.js` connects MetaMask, reads the selected wallet's role through `getRoleOf`, and returns a contract object. `ipfs.js` uploads certificates through the local certificate API and verifies retrieved or user-selected copies. `coldchain.js` reads cold-chain breach events. The React app in `frontend/src/` imports these modules; they are also exercised directly by the tests.

```js
import { getContract } from "./lib/wallet.js";
import { verifyBatchCertificate, verifyCertificateFile, uploadCertificate } from "./lib/ipfs.js";
import { getColdChainAlerts } from "./lib/coldchain.js";

// Patient / public view
const cert = await verifyBatchCertificate(contract, batchId);
// cert.valid (true after verified retrieval), cert.url (verified local API), cert.onChainCid
// cert.computedCid is the verified CID for compatibility, not a browser recalculation
const alerts = await getColdChainAlerts(contract, batchId);
// [{ temperature: 15, timestamp: Date, blockNumber, txHash }, ...]

// "Check a copy" (a file the user picked)
const r = await verifyCertificateFile(fileInput.files[0], batch.certificateHash);

// Manufacturer view: upload, then register with the returned CID
const { cid } = await uploadCertificate(file);
await contract.registerBatch(id, drugName, cid);
```

- The certificate check uses the local API to retrieve and verify the file. `verifyCertificateFile` still checks a local copy offline: small files use browser SHA-256 and larger files load `ipfs-unixfs-importer` from the jsDelivr CDN.
- Set `PINATA_JWT` and `CERTIFICATE_ALLOWED_ORIGIN` in the ignored `.env`, then run `npm run certificates:serve` for browser upload and retrieval. The Node CLI and local demo also use the JWT; the browser does not receive it. See [the certificate integration guide](docs/certificate-integration.md) for API endpoints, examples, and tests.
- Normal in-range readings are not logged on-chain (to keep each reading cheap), so `getColdChainAlerts` returns the complete list of breaches, not a full temperature chart.
- Event searches start at the contract's deployment block. For the shared Sepolia contract it is built in (block 12253747); for other deployments pass `{ fromBlock }`, otherwise the module looks it up itself, which needs an archive RPC node.
- `frontend/lib/package.json` only marks these files as ES modules so the Node tests can load them. It does not affect the browser.

## Repository link

Public repository: <https://github.com/Mitul9703/CSE540-Fall26-Team-26>
