import { NavLink } from "react-router-dom";
import { useWallet } from "../context/WalletContext.jsx";
import { RoleBadge } from "./ui.jsx";
import { shortAddr } from "../lib/chain.js";

function Logo() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2l8 4.5v9L12 22l-8-6.5v-9L12 2z" fill="#0e7490" opacity=".12" />
      <path d="M12 2l8 4.5v9L12 22l-8-6.5v-9L12 2z" stroke="#0e7490" strokeWidth="1.6" />
      <path d="M8.5 12l2.5 2.5 4.5-5" stroke="#0e7490" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function TopNav() {
  const { connected, address, role, connect, connecting } = useWallet();

  return (
    <header className="topbar">
      <div className="container d-flex align-items-center" style={{ height: 62, gap: 22 }}>
        <NavLink to="/" className="brand">
          <Logo />
          PharmaProv
        </NavLink>

        <nav className="d-flex" style={{ gap: 4, marginLeft: 6 }}>
          <NavLink to="/" end className={({ isActive }) => `nav-pill ${isActive ? "active" : ""}`}>
            Supply Chain App
          </NavLink>
          <NavLink to="/verify" className={({ isActive }) => `nav-pill ${isActive ? "active" : ""}`}>
            Public Verify
          </NavLink>
        </nav>

        <div className="ms-auto d-flex align-items-center" style={{ gap: 12 }}>
          {connected ? (
            <div className="wallet-chip">
              <span className="live-dot" />
              <span className="addr">{shortAddr(address)}</span>
              <RoleBadge role={role} />
            </div>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={connect} disabled={connecting}>
              {connecting ? "Connecting…" : "Connect Wallet"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
