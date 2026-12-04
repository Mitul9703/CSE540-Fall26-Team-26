import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useWallet } from "../context/WalletContext.jsx";
import { readBatch, shortAddr } from "../lib/chain.js";
import { Stepper, StatusPill, CertifiedMark } from "../components/ui.jsx";
import ColdChainCard from "../components/ColdChainCard.jsx";
import CertificateCard from "../components/CertificateCard.jsx";

// Public, no-wallet page. Look up a batch by ID (or via ?batch=1002, e.g. from a
// QR code) and see its full story plus a certificate authenticity check.
export default function VerifyPage() {
  const { readContract } = useWallet();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("batch") || "");
  const [batch, setBatch] = useState(null);
  const [history, setHistory] = useState([]);
  const [status, setStatus] = useState("idle"); // idle | loading | ready | notfound

  const lookup = useCallback(async (id) => {
    if (!id) return;
    setStatus("loading");
    setBatch(null);
    const b = await readBatch(readContract, id);
    if (!b) { setStatus("notfound"); return; }
    setBatch(b);
    try { setHistory(await readContract.getHistory(id)); } catch { setHistory([]); }
    setStatus("ready");
  }, [readContract]);

  // Auto-run when arriving with ?batch=…
  useEffect(() => {
    const id = params.get("batch");
    if (id) lookup(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(e) {
    e.preventDefault();
    setParams(query ? { batch: query } : {});
    lookup(query);
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div className="text-center" style={{ padding: "14px 0 26px" }}>
        <h1 className="h2 fw-bold mb-2">Verify a medicine batch</h1>
        <p className="section-muted mb-0" style={{ fontSize: 14.5 }}>
          Enter a batch ID (or scan the code on the pack) to see its history and check the certificate is authentic.
        </p>
      </div>

      <form className="pp-card p-3 d-flex gap-2" onSubmit={onSubmit}>
        <input className="form-control" placeholder="Enter batch ID, e.g. 1002"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn btn-primary" disabled={status === "loading"}>
          {status === "loading" ? "Looking up…" : "Look up"}
        </button>
      </form>

      {status === "notfound" && <div className="verify-bad mt-4">No batch found with ID #{query}.</div>}

      {status === "ready" && batch && (
        <div className="pp-card mt-4">
          <div className="p-4 d-flex justify-content-between align-items-start flex-wrap gap-2" style={{ borderBottom: "1px solid var(--pp-border)" }}>
            <div>
              <h2 className="h4 mb-1">{batch.drugName}</h2>
              <span className="mono">Batch #{batch.id}</span>
            </div>
            <div className="d-flex gap-2 flex-wrap align-items-center">
              {batch.certified ? <span className="chk">✓ Regulator certified</span> : <span className="chk no">Not certified</span>}
              {batch.coldChainBreached ? <span className="alert-chip">Cold chain alert</span> : <span className="safe-chip">Cold chain OK</span>}
            </div>
          </div>
          <div className="p-4">
            <div className="row g-4">
              <div className="col-md-6">
                <div className="panel-title">Journey</div>
                <Stepper statusIndex={batch.statusIndex} />
                <div className="panel-title mt-4">Handled by</div>
                <ul className="timeline">
                  {history.map((addr, i) => (
                    <li key={i}>
                      <div className="who">{i === 0 ? "Manufacturer" : `Custody ${i}`}</div>
                      <div className="r"><span className="addr">{shortAddr(addr)}</span></div>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="col-md-6 d-flex flex-column gap-3">
                <ColdChainCard contract={readContract} batchId={batch.id} breached={batch.coldChainBreached} />
                <CertificateCard batchId={batch.id} cid={batch.certificateHash} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
