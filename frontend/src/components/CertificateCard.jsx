import { useState } from "react";
import { verifyCertificate, verifyCertificateFile, certificateUrl } from "../../lib/ipfs.js";

// Shows the batch's certificate (stored off-chain on IPFS) and lets anyone:
//   1. View it      - opens the PDF straight from an IPFS gateway (no server).
//   2. Check authenticity - fetches it through the local certificate API, which
//      only returns bytes after Helia verifies them against the CID, then lets
//      you open that verified copy.
//   3. Check a local copy - recomputes the CID of a file you pick and compares.
const GATEWAY = import.meta.env.VITE_PINATA_GATEWAY || undefined;

export default function CertificateCard({ batchId, cid }) {
  const [result, setResult] = useState(null); // {ok, text}
  const [verifiedUrl, setVerifiedUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const viewUrl = certificateUrl(cid, GATEWAY);

  async function checkAuthenticity() {
    setBusy(true);
    setResult(null);
    try {
      const r = await verifyCertificate(cid);
      const blobUrl = URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" }));
      setVerifiedUrl(blobUrl);
      setResult({ ok: true, text: "Authentic. The file fetched from IPFS matches the fingerprint stored on-chain." });
    } catch {
      setResult({
        ok: false,
        text: "Could not reach the certificate service. Make sure it is running (npm run certificates:serve) on the same machine.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function checkLocalCopy(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await verifyCertificateFile(file, cid);
      setResult(
        r.valid
          ? { ok: true, text: "This file matches the on-chain fingerprint. It has not been altered." }
          : { ok: false, text: "This file does NOT match the on-chain fingerprint. It may have been changed." }
      );
    } catch {
      setResult({ ok: false, text: "Could not read that file." });
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  return (
    <div className="pp-card p-4 h-100">
      <div className="panel-title">Lab certificate</div>
      <div className="d-flex align-items-center gap-2 mb-3">
        <div style={{ width: 38, height: 38, borderRadius: 8, background: "var(--pp-danger-soft)", color: "var(--pp-danger)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 3v5h5M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V8l-6-5z" /></svg>
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>certificate_{batchId}.pdf</div>
          <div className="section-muted" style={{ fontSize: 12 }}>Stored off-chain on IPFS</div>
        </div>
      </div>

      <div className="section-muted mb-1" style={{ fontSize: 12 }}>On-chain fingerprint (CID)</div>
      <div className="cid-box mb-3">{cid}</div>

      <div className="d-flex gap-2 flex-wrap mb-2">
        <a className="btn btn-primary btn-sm" href={viewUrl} target="_blank" rel="noreferrer">View certificate</a>
        <button className="btn btn-outline-secondary btn-sm" onClick={checkAuthenticity} disabled={busy}>
          {busy ? "Checking…" : "Check authenticity"}
        </button>
        <label className="btn btn-outline-secondary btn-sm mb-0">
          Check a local copy
          <input type="file" accept="application/pdf" hidden onChange={checkLocalCopy} />
        </label>
      </div>

      {verifiedUrl && (
        <div className="mb-2">
          <a href={verifiedUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>Open the verified copy ›</a>
        </div>
      )}

      {result && (
        <div className={result.ok ? "verify-ok" : "verify-bad"}>
          <span>{result.ok ? "✓" : "!"}</span>
          <span>{result.text}</span>
        </div>
      )}
    </div>
  );
}
