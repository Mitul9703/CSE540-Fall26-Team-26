import { useState } from "react";
import { ethers } from "ethers";
import { useWallet } from "../context/WalletContext.jsx";
import { STATUS, friendlyError } from "../lib/chain.js";

// Role- and ownership-gated write actions for one batch.
export default function BatchActions({ batch, onDone }) {
  const { connected, address, role, writeContract } = useWallet();
  const [newOwner, setNewOwner] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  if (!connected) return null;

  const isOwner = address && batch.currentOwner && address.toLowerCase() === batch.currentOwner.toLowerCase();
  const canAdvance = isOwner && batch.statusIndex < STATUS.length - 1;
  const canCertify = role === "Regulator" && !batch.certified;
  if (!isOwner && !canCertify) return null;

  async function run(fn, okText) {
    setBusy(true); setMsg(null);
    try {
      const tx = await fn();
      await tx.wait();
      setMsg({ ok: true, text: okText });
      if (onDone) onDone();
    } catch (err) {
      setMsg({ ok: false, text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  const nextStatus = STATUS[batch.statusIndex + 1];

  return (
    <div className="pp-card p-4">
      <div className="panel-title">Actions</div>
      <div className="d-flex gap-2 flex-wrap">
        {canAdvance && (
          <button className="btn btn-outline-secondary btn-sm" disabled={busy}
            onClick={() => run(() => writeContract.updateStatus(batch.id, batch.statusIndex + 1), `Status advanced to ${nextStatus}.`)}>
            Advance to {nextStatus}
          </button>
        )}
        {isOwner && (
          <button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setShowTransfer((v) => !v)}>
            Transfer custody
          </button>
        )}
        {canCertify && (
          <button className="btn btn-primary btn-sm" disabled={busy}
            onClick={() => run(() => writeContract.certifyBatch(batch.id), "Batch certified.")}>
            Certify batch
          </button>
        )}
      </div>

      {showTransfer && isOwner && (
        <div className="mt-3 d-flex gap-2 flex-wrap align-items-start">
          <input className="form-control form-control-sm mono" style={{ maxWidth: 360 }}
            placeholder="New owner address 0x…" value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)} />
          <button className="btn btn-primary btn-sm" disabled={busy}
            onClick={() => {
              if (!ethers.isAddress(newOwner.trim())) { setMsg({ ok: false, text: "Enter a valid address." }); return; }
              run(() => writeContract.transferCustody(batch.id, newOwner.trim()), "Custody transferred.").then(() => { setNewOwner(""); setShowTransfer(false); });
            }}>
            Send
          </button>
        </div>
      )}

      {msg && <div className={`mt-3 ${msg.ok ? "verify-ok" : "verify-bad"}`}>{msg.text}</div>}
    </div>
  );
}
