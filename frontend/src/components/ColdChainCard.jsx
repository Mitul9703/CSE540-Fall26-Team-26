import { useState } from "react";
import { getColdChainAlerts } from "../../lib/coldchain.js";

// Cold-chain status for one batch.
//
// The breach STATUS (breached / OK) comes from the on-chain flag and works on
// any RPC. The detailed temperature readings come from scanning event logs,
// which some free RPCs (for example Alchemy's free tier, capped at a 10-block
// range) will not do. So the status is always shown from the flag, and the
// readings are fetched on demand with a button, with a clear note if the RPC
// cannot provide them. Only out-of-range readings are logged on-chain, so the
// list only ever has entries for a breached batch.
export default function ColdChainCard({ contract, batchId, breached }) {
  const [alerts, setAlerts] = useState(null);
  const [state, setState] = useState("idle"); // idle | loading | done | error

  async function loadReadings() {
    setState("loading");
    try {
      const provider = contract.runner?.provider ?? contract.runner;
      const latest = await provider.getBlockNumber();
      const fromBlock = Math.max(0, latest - 100000); // bounded window, covers this contract's life
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 20000));
      const a = await Promise.race([
        getColdChainAlerts(contract, batchId, { fromBlock }),
        timeout,
      ]);
      setAlerts(a);
      setState("done");
    } catch (err) {
      console.error("Cold-chain history failed:", err);
      setState("error");
    }
  }

  return (
    <div className="pp-card p-4 h-100">
      <div className="panel-title">Cold chain</div>

      {breached ? (
        <div className="breach-box">
          <div className="big">Cold chain breached</div>
          <div style={{ fontSize: 13, color: "#991b1b", marginTop: 4 }}>
            This batch left the safe 2–8°C range in transit. It is flagged permanently on-chain.
          </div>
        </div>
      ) : (
        <div className="safe-box">
          <div className="big">Stayed within 2–8°C</div>
          <div style={{ fontSize: 13, color: "#166534", marginTop: 4 }}>No breach recorded on-chain.</div>
        </div>
      )}

      {breached && (
        <div className="mt-3">
          {state === "idle" && (
            <button className="btn btn-outline-secondary btn-sm" onClick={loadReadings}>
              Load temperature readings
            </button>
          )}
          {state === "loading" && (
            <div className="section-muted" style={{ fontSize: 12.5 }}>Loading readings…</div>
          )}
          {state === "done" && alerts && alerts.length > 0 && (
            <ul className="list-unstyled mb-0" style={{ fontSize: 13 }}>
              {alerts.map((a, i) => (
                <li key={i} className="d-flex justify-content-between py-1" style={{ borderTop: i ? "1px solid var(--pp-border)" : "none" }}>
                  <span style={{ fontWeight: 600, color: "var(--pp-danger)" }}>{a.temperature}°C</span>
                  <span className="section-muted">{a.timestamp ? a.timestamp.toLocaleString() : ""}</span>
                </li>
              ))}
            </ul>
          )}
          {state === "done" && alerts && alerts.length === 0 && (
            <div className="section-muted" style={{ fontSize: 12.5 }}>No individual readings found in the recent window.</div>
          )}
          {state === "error" && (
            <div className="section-muted" style={{ fontSize: 12.5 }}>
              Could not load the readings on this RPC endpoint (see the browser console for details). The breach flag above is authoritative. To list the readings, use an RPC whose free tier allows wide event-log queries, such as Infura.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
