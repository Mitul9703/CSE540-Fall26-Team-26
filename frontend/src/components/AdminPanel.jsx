import { useState } from "react";
import { ethers } from "ethers";
import { useWallet } from "../context/WalletContext.jsx";
import { friendlyError } from "../lib/chain.js";

const ROLE_FN = {
  Manufacturer: "addManufacturer",
  Distributor: "addDistributor",
  Pharmacy: "addPharmacy",
  Regulator: "addRegulator",
};

// Admin-only: grant a supply-chain role to a wallet address.
export default function AdminPanel() {
  const { writeContract } = useWallet();
  const [addr, setAddr] = useState("");
  const [role, setRole] = useState("Manufacturer");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    if (!ethers.isAddress(addr.trim())) {
      setMsg({ kind: "error", text: "Enter a valid wallet address (0x…)." });
      return;
    }
    setBusy(true);
    try {
      const tx = await writeContract[ROLE_FN[role]](addr.trim());
      await tx.wait();
      setMsg({ kind: "success", text: `Granted ${role} to ${addr.trim()}.` });
      setAddr("");
    } catch (err) {
      setMsg({ kind: "error", text: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pp-card p-4 mb-4" onSubmit={submit} style={{ maxWidth: 560 }}>
      <h2 className="h5 mb-3">Assign a role</h2>
      <div className="mb-3">
        <label className="form-label fw-semibold" style={{ fontSize: 13 }}>Wallet address</label>
        <input className="form-control mono" value={addr}
          onChange={(e) => setAddr(e.target.value)} placeholder="0x…" />
      </div>
      <div className="mb-3">
        <label className="form-label fw-semibold" style={{ fontSize: 13 }}>Role</label>
        <select className="form-select" value={role} onChange={(e) => setRole(e.target.value)}>
          {Object.keys(ROLE_FN).map((r) => <option key={r}>{r}</option>)}
        </select>
      </div>
      {msg && (
        <div className={`mb-3 ${msg.kind === "error" ? "verify-bad" : msg.kind === "success" ? "verify-ok" : "role-banner"}`}>
          {msg.text}
        </div>
      )}
      <button className="btn btn-primary w-100" disabled={busy}>
        {busy ? "Granting…" : "Grant role"}
      </button>
    </form>
  );
}
