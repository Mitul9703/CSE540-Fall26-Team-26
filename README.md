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
│   ├── deploy.js                     # deploys the contract and assigns roles
│   ├── assignRoles.js                # assigns roles on an already-deployed contract
│   ├── oracle.js                     # simulated temperature sensor (oracle)
│   ├── ipfs.js                       # certificate upload to IPFS (Pinata) and tamper check
│   ├── demoFlow.js                   # end-to-end demo of oracle + IPFS on a local chain
│   └── lib/chain.js                  # shared helper: connects the scripts to the contract
├── samples/
│   └── lab-certificate-sample.txt    # sample (fictional) lab certificate for the demo
├── test/
│   ├── PharmaProvenance.test.js      # contract test suite
│   ├── Oracle.test.js                # oracle tests
│   ├── Ipfs.test.js                  # IPFS upload / verification tests (offline)
│   └── FrontendLib.test.js           # tests for frontend/lib/ipfs.js and coldchain.js
├── frontend/
│   └── lib/
│       ├── wallet.js                 # connects MetaMask and detects the user's role
│       ├── ipfs.js                   # browser: open and verify certificates, upload to Pinata
│       ├── coldchain.js              # browser: list the cold-chain breaches for a batch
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

### Using them from the frontend (`frontend/lib/ipfs.js`, `frontend/lib/coldchain.js`)

Browser versions for the pages, used next to `wallet.js`:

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

## How the Frontend Signs In

The file `frontend/lib/wallet.js` handles signing in. It connects the user's MetaMask wallet, reads which role that wallet has by calling `getRoleOf`, and returns a ready contract object. The frontend uses the returned role to decide which actions to show. For example, a Manufacturer sees the register button, while a Patient only sees the read-only view.

## Status

Done:
- Smart contract, tests, deploy and role scripts
- Wallet sign-in module (`frontend/lib/wallet.js`)
- Simulated temperature oracle (`scripts/oracle.js`)
- IPFS certificate upload and verification (`scripts/ipfs.js`, `frontend/lib/ipfs.js`)
- Cold-chain alert reader for the frontend (`frontend/lib/coldchain.js`)

Not done yet:
- Frontend pages
