import { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useWallet } from "../context/WalletContext.jsx";
import { readBatch, shortAddr } from "../lib/chain.js";
import { Stepper, StatusPill, CertifiedMark } from "../components/ui.jsx";
import ColdChainCard from "../components/ColdChainCard.jsx";
import CertificateCard from "../components/CertificateCard.jsx";
import BatchActions from "../components/BatchActions.jsx";

export default function BatchDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { readContract } = useWallet();
  const [batch, setBatch] = useState(null);
  const [history, setHistory] = useState([]);
  const [state, setState] = useState("loading"); // loading | ready | notfound

  const load = useCallback(async () => {
    setState("loading");
    const b = await readBatch(readContract, id);
    if (!b) { setState("notfound"); return; }
    setBatch(b);
    try { setHistory(await readContract.getHistory(id)); } catch { setHistory([]); }
    setState("ready");
  }, [readContract, id]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") return <div className="pp-card p-4 text-center section-muted">Loading batch #{id}…</div>;
  if (state === "notfound") return (
    <div>
      <button className="back-link mb-3" onClick={() => navigate("/")}>‹ Back to batches</button>
      <div className="verify-bad">No batch found with ID #{id}.</div>
    </div>
  );

  return (
    <div>
      <button className="back-link mb-3" onClick={() => navigate("/")}>‹ Back to batches</button>

      <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4">
        <div>
          <h1 className="h2 fw-bold mb-2">{batch.drugName}</h1>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <span className="mono">Batch #{batch.id}</span>
            <StatusPill status={batch.status} />
            <CertifiedMark certified={batch.certified} />
            {batch.coldChainBreached
              ? <span className="alert-chip">Cold chain breached</span>
              : <span className="safe-chip">Cold chain OK</span>}
          </div>
        </div>
      </div>

      <div className="pp-card p-4 mb-4">
        <div className="panel-title">Journey</div>
        <Stepper statusIndex={batch.statusIndex} />
      </div>

      <div className="row g-3 mb-4">
        <div className="col-md-6">
          <div className="pp-card p-4 h-100">
            <div className="panel-title">Custody chain</div>
            <ul className="timeline">
              {history.map((addr, i) => (
                <li key={i}>
                  <div className="who">{i === 0 ? "Registered by manufacturer" : `Custody ${i}`}</div>
                  <div className="r"><span className="addr">{shortAddr(addr)}</span></div>
                </li>
              ))}
              {history.length === 0 && <li className="section-muted">No custody records.</li>}
            </ul>
          </div>
        </div>
        <div className="col-md-6">
          <ColdChainCard contract={readContract} batchId={batch.id} breached={batch.coldChainBreached} />
        </div>
        <div className="col-md-6">
          <CertificateCard batchId={batch.id} cid={batch.certificateHash} />
        </div>
        <div className="col-md-6">
          <div className="pp-card p-4 h-100">
            <div className="panel-title">Summary</div>
            <Row k="Batch ID" v={<span className="mono">#{batch.id}</span>} />
            <Row k="Status" v={batch.status} />
            <Row k="Current holder" v={<span className="mono">{shortAddr(batch.currentOwner)}</span>} />
            <Row k="Certified" v={batch.certified ? "Yes" : "No"} />
            <Row k="Cold chain" v={<span style={{ color: batch.coldChainBreached ? "var(--pp-danger)" : "var(--pp-success)" }}>{batch.coldChainBreached ? "Breached" : "OK"}</span>} last />
          </div>
        </div>
      </div>

      <BatchActions batch={batch} onDone={load} />
    </div>
  );
}

function Row({ k, v, last }) {
  return (
    <div className="d-flex justify-content-between py-2" style={{ borderBottom: last ? "none" : "1px solid var(--pp-border)", fontSize: 13.5 }}>
      <span className="section-muted">{k}</span>
      <span className="fw-semibold text-end">{v}</span>
    </div>
  );
}
