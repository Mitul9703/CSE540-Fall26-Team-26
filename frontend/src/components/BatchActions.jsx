import { useState } from "react";
import { ethers } from "ethers";
import { useWallet } from "../context/WalletContext.jsx";
import { STATUS, friendlyError, shortAddr } from "../lib/chain.js";

// Role- and ownership-gated write actions for one batch.
export default function BatchActions({ batch, onDone }) {
  const { connected, address, role, writeContract } = useWallet();
  const [newOwner, setNewOwner] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  if (!connected) return null;

  const isOwner = address && batch.currentOwner && address.toLowerCase() === batch.currentOwner.toLowerCase();
  const isRegulator = role === "Regulator";
  const canAdvance = isOwner && batch.statusIndex < STATUS.length - 1;
  if (!isOwner && !isRegulator) return null;

  // Generic transaction runner (advance status, transfer custody).
  async function run(fn, okText) {
    setBusy(true); setMsg(null);
    try {
      const tx = await fn();
      const receipt = await tx.wait();
      setMsg({ ok: true, text: okText, txHash: receipt.hash });
      if (onDone) onDone();
    } catch (err) {
      setMsg({ ok: false, text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  // Certify has its own handler so we can explain the result in full, and so a
  // "re-certify" attempt on an already-certified batch becomes a teaching moment
  // (the contract blocks it on purpose) rather than a scary red error.
  async function certify() {
    setBusy(true); setMsg(null);
    try {
      const tx = await writeContract.certifyBatch(batch.id);
      const receipt = await tx.wait();
      setMsg({
        ok: true,
        text: `Batch #${batch.id} certified on-chain. Regulator ${shortAddr(address)} has vouched for this batch's quality. The contract recorded it and emitted a BatchCertified event, so the batch now shows as Certified. This cannot be undone or overwritten.`,
        txHash: receipt.hash,
      });
      if (onDone) onDone();
    } catch (err) {
      const m = friendlyError(err);
      if (/already certified/i.test(m)) {
        setMsg({
          ok: true,
          text: `This batch is already certified, so the contract refuses to certify it again. Blocking a second certification is deliberate: it stops anyone forging or overwriting the regulator's approval. The certified status is permanent on-chain.`,
        });
      } else {
        setMsg({ ok: false, text: m });
      }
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
            onClick={() => run(() => writeContract.updateStatus(batch.id, batch.statusIndex + 1), `Status advanced to ${nextStatus} on-chain. Only the current holder can move a batch forward, and it can never go backward.`)}>
            Advance to {nextStatus}
          </button>
        )}
        {isOwner && (
          <button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setShowTransfer((v) => !v)}>
            Transfer custody
          </button>
        )}
        {isRegulator && !batch.certified && (
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={certify}>Certify batch</button>
        )}
        {isRegulator && batch.certified && (
          <button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={certify}>Re-certify (demo)</button>
        )}
      </div>

      {showTransfer && isOwner && (
        <div className="mt-3 d-flex gap-2 flex-wrap align-items-start">
          <input className="form-control form-control-sm mono" style={{ maxWidth: 360 }}
            placeholder="New owner address 0x…" value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)} />
          <button className="btn btn-primary btn-sm" disabled={busy}
            onClick={() => {
              if (!ethers.isAddress(newOwner.trim())) { setMsg({ ok: false, text: "Enter a valid wallet address (0x…)." }); return; }
              run(() => writeContract.transferCustody(batch.id, newOwner.trim()), `Custody transferred to ${shortAddr(newOwner.trim())}. That wallet is now the current holder and the only one that can act on this batch next.`).then(() => { setNewOwner(""); setShowTransfer(false); });
            }}>
            Send
          </button>
        </div>
      )}

      {msg && (
        <div className={`mt-3 ${msg.ok ? "verify-ok" : "verify-bad"}`} style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
          <div>{msg.text}</div>
          {msg.txHash && (
            <a href={`https://sepolia.etherscan.io/tx/${msg.txHash}`} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
              View transaction on Etherscan ›
            </a>
          )}
        </div>
      )}
    </div>
  );
}
