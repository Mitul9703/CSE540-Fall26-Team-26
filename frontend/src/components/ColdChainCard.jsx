import { useEffect, useState } from "react";
import { getColdChainAlerts } from "../../lib/coldchain.js";

// Reads the ColdChainBreached events the oracle left on-chain and shows them.
// If the batch flag is clear and no events are found, it shows an "in range" box.
export default function ColdChainCard({ contract, batchId, breached }) {
  const [alerts, setAlerts] = useState(null); // null = loading, [] = none
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    // Guard against an RPC that never answers: fail after 20s instead of hanging.
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 20000));
    (async () => {
      try {
        // Only scan a recent, bounded window instead of from a hardcoded deploy
        // block. This contract is days old, so ~200k blocks (about a month) more
        // than covers it, and it keeps the query small for any RPC.
        const provider = contract.runner?.provider ?? contract.runner;
        const latest = await provider.getBlockNumber();
        const fromBlock = Math.max(0, latest - 200000);
        const a = await Promise.race([
          getColdChainAlerts(contract, batchId, { fromBlock }),
          timeout,
        ]);
        if (active) setAlerts(a);
      } catch (err) {
        console.error("Cold-chain history failed:", err);
        if (active) {
          setError("Could not load the breach history from this RPC endpoint. Open the browser console for the exact error, or set a Sepolia RPC that supports event logs (such as Alchemy) in frontend/.env and restart the dev server.");
        }
      }
    })();
    return () => { active = false; };
  }, [contract, batchId]);

  return (
    <div className="pp-card p-4 h-100">
      <div className="panel-title">Cold chain</div>

      {!breached && alerts && alerts.length === 0 && (
        <div className="safe-box">
          <div className="big">Stayed within 2–8°C</div>
          <div style={{ fontSize: 13, color: "#166534", marginTop: 4 }}>No breach events recorded by the oracle.</div>
        </div>
      )}

      {(breached || (alerts && alerts.length > 0)) && (
        <div className="breach-box">
          <div className="big">Cold chain breached</div>
          <div style={{ fontSize: 13, color: "#991b1b", marginTop: 4 }}>
            This batch left the safe 2–8°C range in transit. It is flagged permanently on-chain.
          </div>
        </div>
      )}

      {alerts === null && !error && <div className="section-muted mt-3" style={{ fontSize: 13 }}>Loading breach history…</div>}
      {error && <div className="section-muted mt-3" style={{ fontSize: 13 }}>{error}</div>}

      {alerts && alerts.length > 0 && (
        <ul className="list-unstyled mt-3 mb-0" style={{ fontSize: 13 }}>
          {alerts.map((a, i) => (
            <li key={i} className="d-flex justify-content-between py-1" style={{ borderTop: i ? "1px solid var(--pp-border)" : "none" }}>
              <span style={{ fontWeight: 600, color: "var(--pp-danger)" }}>{a.temperature}°C</span>
              <span className="section-muted">{a.timestamp ? a.timestamp.toLocaleString() : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
