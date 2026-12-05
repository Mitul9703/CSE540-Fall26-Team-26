import { useCallback, useEffect, useState } from "react";
import { useWallet } from "../context/WalletContext.jsx";
import { readAllBatches } from "../lib/chain.js";
import BatchTable from "../components/BatchTable.jsx";
import RegisterForm from "../components/RegisterForm.jsx";
import AdminPanel from "../components/AdminPanel.jsx";

function roleBanner(role, connected) {
  if (!connected) return <>Connect a wallet to act. Anyone can still read every batch below.</>;
  switch (role) {
    case "Manufacturer": return <>You can <strong>register new batches</strong> and manage batches you currently hold.</>;
    case "Distributor": return <>You can <strong>update status</strong> and <strong>transfer custody</strong> for batches you hold.</>;
    case "Pharmacy": return <>You can <strong>receive</strong> batches and mark them <strong>dispensed</strong>.</>;
    case "Regulator": return <>You can <strong>certify</strong> any registered batch. You never take custody.</>;
    case "Admin": return <>You can <strong>assign roles</strong> to wallet addresses.</>;
    default: return <>Your wallet has no supply-chain role yet. Ask the admin to grant you one. You can still read every batch.</>;
  }
}

export default function MainApp() {
  const { readContract, connected, role, connect } = useWallet();
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showRegister, setShowRegister] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setBatches(await readAllBatches(readContract));
    } catch (err) {
      setError("Could not read batches from the network. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [readContract]);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="d-flex justify-content-between align-items-end flex-wrap gap-2">
        <div>
          <h1 className="h3 fw-bold mb-1">Batches</h1>
          <p className="section-muted mb-0" style={{ fontSize: 14 }}>Every medicine batch on the chain, with its live status.</p>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-secondary btn-sm" onClick={load} disabled={loading}>
            {loading ? "Loading…" : "Reload"}
          </button>
          {connected && role === "Manufacturer" && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowRegister((v) => !v)}>
              {showRegister ? "Close" : "+ Register batch"}
            </button>
          )}
          {connected && role === "Admin" && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdmin((v) => !v)}>
              {showAdmin ? "Close" : "Assign roles"}
            </button>
          )}
          {!connected && (
            <button className="btn btn-primary btn-sm" onClick={connect}>Connect Wallet</button>
          )}
        </div>
      </div>

      <div className="role-banner my-3"><span>{roleBanner(role, connected)}</span></div>

      {showRegister && role === "Manufacturer" && (
        <RegisterForm onDone={() => { setShowRegister(false); load(); }} />
      )}
      {showAdmin && role === "Admin" && <AdminPanel />}

      {error ? (
        <div className="verify-bad">{error}</div>
      ) : loading ? (
        <div className="pp-card p-4 text-center section-muted">Loading batches…</div>
      ) : (
        <BatchTable batches={batches} />
      )}
    </>
  );
}
