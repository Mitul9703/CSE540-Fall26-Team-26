import { useNavigate } from "react-router-dom";
import { StatusPill, CertifiedMark, ColdChainChip } from "./ui.jsx";
import { shortAddr } from "../lib/chain.js";

export default function BatchTable({ batches }) {
  const navigate = useNavigate();

  if (batches.length === 0) {
    return (
      <div className="pp-card p-4 text-center section-muted">
        No batches registered yet.
      </div>
    );
  }

  return (
    <div className="pp-card" style={{ overflow: "hidden" }}>
      <table className="pp-table">
        <thead>
          <tr>
            <th>Batch</th>
            <th>Drug</th>
            <th>Current holder</th>
            <th>Status</th>
            <th>Certified</th>
            <th>Cold chain</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {batches.map((b) => (
            <tr key={b.id} className="clickable" onClick={() => navigate(`/batch/${b.id}`)}>
              <td className="mono" style={{ fontWeight: 500 }}>#{b.id}</td>
              <td style={{ fontWeight: 600 }}>{b.drugName}</td>
              <td className="section-muted" style={{ fontSize: 13 }}>
                <span className="mono">{shortAddr(b.currentOwner)}</span>
              </td>
              <td><StatusPill status={b.status} /></td>
              <td><CertifiedMark certified={b.certified} /></td>
              <td><ColdChainChip breached={b.coldChainBreached} /></td>
              <td style={{ textAlign: "right", color: "var(--pp-border-strong)" }}>›</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
