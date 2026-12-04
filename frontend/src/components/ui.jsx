// Small presentational helpers shared across pages.
import { STATUS } from "../lib/chain.js";

export function RoleBadge({ role }) {
  return <span className={`badge-pill rb-${role}`}>{role}</span>;
}

export function StatusPill({ status }) {
  return <span className={`status-pill st-${status}`}>{status}</span>;
}

export function CertifiedMark({ certified }) {
  return certified ? (
    <span className="chk">✓ Certified</span>
  ) : (
    <span className="chk no">Not yet</span>
  );
}

export function ColdChainChip({ breached, temp }) {
  return breached ? (
    <span className="alert-chip">Breached{temp != null ? ` · ${temp}°C` : ""}</span>
  ) : (
    <span className="safe-chip">In range</span>
  );
}

// Horizontal Created → Shipped → Received → Dispensed stepper.
export function Stepper({ statusIndex }) {
  return (
    <div className="stepper">
      {STATUS.map((label, i) => {
        const cls = i < statusIndex ? "done" : i === statusIndex ? "current" : "";
        return (
          <div key={label} style={{ display: "contents" }}>
            <div className={`step ${cls}`}>
              <div className="ring">{i < statusIndex ? "✓" : i + 1}</div>
              <small>{label}</small>
            </div>
            {i < STATUS.length - 1 && <div className={`bar ${i < statusIndex ? "done" : ""}`} />}
          </div>
        );
      })}
    </div>
  );
}

export function Banner({ kind = "info", children }) {
  const cls = kind === "error" ? "verify-bad" : kind === "success" ? "verify-ok" : "role-banner";
  return <div className={cls}>{children}</div>;
}
