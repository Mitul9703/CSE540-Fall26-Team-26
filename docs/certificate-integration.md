# Certificate integration for the local demo

The certificate API holds `PINATA_JWT` on the server. Browser code must never request or store that credential. The API listens on `127.0.0.1` only. Do not port-forward or deploy this unauthenticated upload service publicly.

## Start

From `blockchain-certificate-enhancements`, run `npm ci`. In the ignored `.env`, set `PINATA_JWT` to your Pinata JWT, `PINATA_GATEWAY` to `https://gateway.pinata.cloud` (or a trustless CAR capable Pinata gateway), `CERTIFICATE_PORT=3001`, and `CERTIFICATE_ALLOWED_ORIGIN` to the exact origin serving the frontend, such as `http://127.0.0.1:5500`. Start with `npm run certificates:serve`. Serve frontend files over HTTP at that origin; opening an HTML file with `file://` has a `null` origin and is rejected.

The copy of `.env` in this worktree is Git ignored. Keep it private. For a new machine, create it from `.env.example` and fill in the values locally.

## API

| Operation | Request | Response |
| --- | --- | --- |
| Upload PDF | `POST /api/certificates`, multipart field `file` | `201 {"cid":"baf..."}` |
| Retrieve verified PDF | `GET /api/certificates/:cid` | `200` with `application/pdf` bytes |
| Compare a local PDF | `POST /api/certificates/:cid/verify`, multipart field `file` | `200 {"valid":true}` or `{"valid":false}` |

PDFs must start with `%PDF-`, have a `.pdf` filename, and be at most 5 MiB. Bad input returns 400 or 413. Unavailable content returns 404. An upstream or integrity retrieval failure returns 502; it is never reported as a successful verification. A browser from another origin receives 403. Configure the exact frontend origin in `.env` to receive CORS headers.

```js
import { uploadCertificate, verifyBatchCertificate, verifyCertificateFile } from "./lib/ipfs.js";

// Manufacturer: send the selected File to the local API, then register its CID.
const { cid } = await uploadCertificate(pdfFile);
await (await contract.registerBatch(batchId, drugName, cid)).wait();

// Any viewer: get the CID from the chain and retrieve verified bytes.
const result = await verifyBatchCertificate(contract, batchId);
const pdfUrl = URL.createObjectURL(new Blob([result.bytes], { type: "application/pdf" }));
// Set an iframe/link to pdfUrl; revoke it when finished.

// Compare a separately supplied copy against this project's CID profile.
const batch = await contract.getBatch(batchId);
const copyResult = await verifyCertificateFile(suspectPdfFile, batch.certificateHash);
```

`verifyBatchCertificate` and `verifyCertificate` keep their existing names and return `{valid,onChainCid,computedCid,url,bytes}`. Successful retrieval has `valid: true` because the server's Helia fetch verifies IPFS blocks against the requested CID. `url` points to the verified local API, so opening it performs a new verified retrieval. `computedCid` is kept for compatibility and equals the CID verified by the server; the browser does not independently recompute it on this path. A 404 or 502 throws. `certificateUrl(cid)` remains available for a direct gateway link, which does not itself verify retrieval. `verifyCertificateFile` retains the teammate's offline CID computation for files pinned with the project's CIDv1/raw-leaf layout; a modified copy returns `valid: false`. For arbitrary external UnixFS import settings, use verified retrieval and direct byte comparison through `/verify` instead of assuming that an offline re-import will recreate the same CID.

The existing Node CLI (`npm run ipfs -- cid|upload|verify|download`) and oracle/demo scripts remain available. CLI and demo uploads now share the same Pinata V3 upload implementation as the certificate API; the JWT stays in the local Node process. The browser uploads through the local API without receiving a JWT. The CLI still accepts the teammate's sample text certificate; the HTTP certificate API accepts PDFs only.

For the full local demo with a real Pinata upload, run `npx hardhat node` in one terminal and `npm run demo:local` in a second terminal with `PINATA_JWT` set in the ignored `.env`. The certificate API is needed for browser certificate actions, but the Node demo uploads directly through the shared V3 module and does not require the API server. To run only the offline CID demonstration, leave `PINATA_JWT` unset in the demo process. The previous automated local-demo check used this offline branch, so it did not exercise the legacy CLI upload endpoint.

## Test commands

`npm test` runs the 65 baseline tests. `npm run test:certificates` runs focused mocked server tests. `npm run test:certificates:live` uses the configured JWT, real Pinata, verified IPFS retrieval, the local API/browser helper, and an in-memory Hardhat deployment. It writes to Pinata but never to Sepolia. The large PDF fixture is already pinned, so that test reuses its CID.
