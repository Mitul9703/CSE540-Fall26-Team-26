# Planned Sepolia integration test (read-only preparation)

**No Sepolia transaction has been sent from this worktree.** The shared deployment file identifies contract `0xe1cd4eAC091FA830Dc6F3afDBc0C33468BBe9583` and admin `0xB4559b5EdD20495976606943d74cDbB76689Aff0`. A read-only public RPC check on 2026-12-03 found deployed code, confirmed that address has the Admin role, and found zero registered batches. The admin balance was about 0.05 Sepolia ETH at that check. Recheck balances immediately before transactions.

## Get ready, step by step

1. Ask the team who controls the shared deployment's admin wallet and which **public addresses** already have Manufacturer and Regulator roles. Ask who will control manufacturer, distributor, pharmacy, and regulator during the test. Share addresses only; never send private keys or recovery phrases in chat or Git.
2. In MetaMask, open **Networks** and enable **Show test networks**, then select **Sepolia**. Create separate test accounts for the actors you will control, or agree with teammates to use their existing test accounts. The contract cannot transfer custody to the same address, so at least two distinct addresses are required. Separate manufacturer, distributor, pharmacy, and regulator wallets make the demonstration clearer. The admin can assign multiple roles to one address if necessary.
3. Ask the admin to confirm roles using the contract's `hasRole(roleHash, address)` read call. `getRoleOf` reports only one role when an address has several. If a role is missing, only the admin can assign it. Agree on a unique, nonzero batch ID and check `getAllBatchIds()` immediately before registering it.
4. Obtain a Sepolia RPC URL from the team's provider account. In this worktree's ignored `.env`, set `SEPOLIA_RPC_URL=...`, `RPC_URL=...` (the same URL for the CLI/oracle), and `CONTRACT_ADDRESS=0xe1cd4eAC091FA830Dc6F3afDBc0C33468BBe9583`. Keep any provider API key embedded in the URL private. There is no reason to set `PRIVATE_KEY` merely for read-only checks or if signing transactions through MetaMask. Do not run the deploy script.
5. Ask a teammate to transfer Sepolia test ETH to each wallet that will send transactions, or use a Sepolia faucet. Check balances before beginning and retain enough for several transactions per active signer. The administrator needs test ETH only if they must assign roles. Pinata uploads and read-only contract calls do not spend test ETH.
6. Keep the existing Pinata JWT in `.env` and start the local certificate API with `npm run certificates:serve`. Set `CERTIFICATE_ALLOWED_ORIGIN` to the exact frontend origin. Test the certificate locally before any chain write. If using the existing oracle CLI, set `ORACLE_PRIVATE_KEY` locally to the **distributor/current owner's test key** only when needed; the oracle script cannot send from a different wallet. Prefer the teammate to run it if they control that key.

## Required settings and wallets

- `SEPOLIA_RPC_URL`: working Sepolia JSON-RPC endpoint for Hardhat and read calls. `RPC_URL` may point to the same endpoint for the CLI/oracle. Both are currently absent from this worktree's `.env`.
- `CONTRACT_ADDRESS`: set to the shared address above for CLI/oracle, or leave blank to use `frontend/lib/deployed-address.json` as documented by the teammate. Do not run `scripts/deploy.js` because it would overwrite the shared deployment file.
- `PINATA_JWT`: already set locally, used by the certificate API, Node CLI upload, and local demo. It must never be put in browser code. `PINATA_GATEWAY` must serve trustless CAR responses for verified fetch.
- Admin signer: required only if role assignments are missing. The deployment admin address alone is insufficient; its test wallet must be controlled by the team. Keep keys out of Git and chat.
- Manufacturer signer with `MANUFACTURER_ROLE`: pays for `registerBatch` and manufacturer-to-distributor `transferCustody`.
- Distributor signer: current owner while Shipped, pays for `updateStatus`, `recordTemperature`, and transfer to pharmacy. `ORACLE_PRIVATE_KEY` must be this wallet's test private key during shipment.
- Pharmacy signer: current owner after the second transfer, pays for Received/Dispensed status transactions if included.
- Regulator signer with `REGULATOR_ROLE`: pays for `certifyBatch`.
- Each transaction sender needs Sepolia test ETH. Fund each participating wallet with a small reserve, then estimate gas at current network fees before executing. Public reads and Pinata uploads need no test ETH. The contract enforces Manufacturer and Regulator roles; custody transfer, status updates, and temperature readings require the current owner. Distributor and Pharmacy roles are useful for the team's presentation but are not enforced by those contract methods.

No role addresses, signing keys, RPC URL, or oracle key are configured in this worktree yet. Use `hasRole` on the shared contract to confirm assigned roles once team wallet addresses are known. `getRoleOf` displays only the first matching role in its priority order, so it is insufficient to prove all roles for a wallet.

You can independently upload/verify the PDF and perform all read-only checks. You can submit `registerBatch` only if you control a wallet with Manufacturer role. Each custody transfer, status change, and oracle reading must be signed by the batch's current owner at that point; if a teammate owns that wallet, they must submit that step or authorize a role/custody arrangement using your test wallet. Certification requires a Regulator wallet. Only the existing admin can assign missing roles. No teammate should provide you a private key just to make the demonstration work.

## Transaction sequence for later approval

1. Start the local certificate API and upload the synthetic original PDF to public Pinata. Record the returned CID and verify retrieval and a modified-copy failure before any chain write. Reuse the previously pinned original CID if the team prefers to avoid another upload.
2. Choose a unique nonzero batch ID; read `getAllBatchIds()` and `getBatch()` to avoid collisions. Confirm the manufacturer role. Call `registerBatch(batchId, "Synthetic Insulin Glargine", cid)` from that signer. Read `getBatch(batchId)` and confirm `certificateHash === cid`, current owner, and Created status.
3. Manufacturer calls `transferCustody(batchId, distributor)`; read `getHistory()` and current owner. Distributor calls `updateStatus(batchId, Shipped)`.
4. Run the existing oracle script from the distributor's wallet with a safe reading and an injected 15 °C reading. Confirm the `ColdChainBreached` event and `coldChainBreached === true`; another safe reading must not clear the flag. The script requires the signer to be current owner.
5. Distributor calls `transferCustody(batchId, pharmacy)`. Pharmacy advances to Received (and Dispensed only if desired for the demo). Confirm custody and status after each step.
6. Regulator calls `certifyBatch(batchId)`. Confirm `certified === true` and the certification event.
7. Read the final `certificateHash` with `getBatch()`. Retrieve through the local verified certificate API. Confirm the original PDF passes `/verify` and the modified PDF returns `valid:false`. A 404/502 is a retrieval failure, not a successful integrity check.
8. Read final `getBatch()` and `getHistory()`. Record transaction hashes, block numbers, events, certificate CID, role checks, custody addresses, final status, certification, and breach flag for the report/demo.

Obtain explicit approval before any Sepolia transaction. This plan does not alter the contract, oracle, or deployment configuration.
