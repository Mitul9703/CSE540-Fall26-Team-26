import { useState } from "react";
import { useWallet } from "../context/WalletContext.jsx";
import { friendlyError } from "../lib/chain.js";
import { uploadCertificate } from "../../lib/ipfs.js";

// Manufacturer-only: upload a certificate to IPFS, then register the batch
// on-chain with the returned CID.
export default function RegisterForm({ onDone }) {
  const { writeContract } = useWallet();
  const [id, setId] = useState("");
  const [drug, setDrug] = useState("");
  const [file, setFile] = useState(null);
  const [cid, setCid] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // {kind, text}

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    if (!id || !drug || !file) {
      setMsg({ kind: "error", text: "Fill in the batch ID, drug name and certificate file." });
      return;
    }
    setBusy(true);
    try {
      setMsg({ kind: "info", text: "Uploading certificate to IPFS…" });
      const up = await uploadCertificate(file);
      setCid(up.cid);
      setMsg({ kind: "info", text: "Certificate pinned. Sending the register transaction…" });
      const tx = await writeContract.registerBatch(Number(id), drug.trim(), up.cid);
      await tx.wait();
      setMsg({ kind: "success", text: `Batch #${id} registered on-chain.` });
      setId(""); setDrug(""); setFile(null);
      if (onDone) onDone();
    } catch (err) {
      setMsg({ kind: "error", text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pp-card p-4 mb-4" onSubmit={submit} style={{ maxWidth: 560 }}>
      <h2 className="h5 mb-1">Register a new batch</h2>
      <p className="section-muted mb-3" style={{ fontSize: 13.5 }}>
        The certificate is uploaded to IPFS and only its fingerprint (CID) is stored on-chain.
      </p>

      <div className="mb-3">
        <label className="form-label fw-semibold" style={{ fontSize: 13 }}>Batch ID</label>
        <input className="form-control" type="number" min="1" value={id}
          onChange={(e) => setId(e.target.value)} placeholder="e.g. 1005" />
      </div>
      <div className="mb-3">
        <label className="form-label fw-semibold" style={{ fontSize: 13 }}>Drug name</label>
        <input className="form-control" value={drug}
          onChange={(e) => setDrug(e.target.value)} placeholder="e.g. Insulin Glargine" />
      </div>
      <div className="mb-3">
        <label className="form-label fw-semibold" style={{ fontSize: 13 }}>Lab certificate (PDF)</label>
        <input className="form-control" type="file" accept="application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </div>

      {cid && <div className="cid-box mb-3">CID: {cid}</div>}
      {msg && (
        <div className={`mb-3 ${msg.kind === "error" ? "verify-bad" : msg.kind === "success" ? "verify-ok" : "role-banner"}`}>
          {msg.text}
        </div>
      )}

      <button className="btn btn-primary w-100" disabled={busy}>
        {busy ? "Working…" : "Upload & register on-chain"}
      </button>
    </form>
  );
}
