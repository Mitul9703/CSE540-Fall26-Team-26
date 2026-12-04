# PharmaProvenance Frontend

A React (Vite) + Bootstrap dApp for the PharmaProvenance supply chain contract.
It reuses the team's existing browser libraries in `frontend/lib/`:

- `wallet.js` connects MetaMask and reads a wallet's role.
- `ipfs.js` uploads and verifies certificates (through the local certificate API).
- `coldchain.js` reads the cold-chain breach events the oracle leaves on-chain.

## What is in it

- **Supply Chain App** (`/`) - connect MetaMask, see a role-based action panel,
  browse every batch, and open a batch for its full detail (journey, custody
  chain, cold-chain alerts, certificate check). Role actions: register a batch
  (manufacturer), transfer custody / advance status (current owner), certify
  (regulator), assign roles (admin).
- **Public Verify** (`/verify`) - no wallet needed. Look up a batch by ID (or
  arrive via `#/verify?batch=1002`, e.g. from a QR code) and check the
  certificate is authentic.

## Run it

```bash
cd frontend
npm install
npm run dev        # opens http://127.0.0.1:5500
```

The dev server runs on port **5500** on purpose, so it matches the certificate
API's allowed origin (`CERTIFICATE_ALLOWED_ORIGIN`, default
`http://127.0.0.1:5500`). Open it over this URL, not as a `file://` page.

### For certificate upload / verify to work

In a second terminal, from the repo root, start the certificate API (it holds
the Pinata key, so the browser never sees it):

```bash
npm run certificates:serve
```

Make sure the repo-root `.env` has `PINATA_JWT` set (see `.env.example`).

### For the cold-chain demo

Run the oracle from the repo root against a batch that is in transit:

```bash
npm run oracle -- --batch 1002 --breach-at 4
```

The breach shows up on that batch's page and on the verify page.

## Config

- The contract address and network are read from `frontend/lib/deployed-address.json`.
- Reads use a public Sepolia RPC. To use your own, create `frontend/.env` with:
  `VITE_SEPOLIA_RPC=https://your-endpoint`
- Writes use whatever network MetaMask is on, so connect MetaMask to Sepolia.

## Build

```bash
npm run build      # output in frontend/dist
npm run preview    # serve the built app on port 5500
```
