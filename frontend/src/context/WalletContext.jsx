import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { connectWallet, onAccountChange } from "../../lib/wallet.js";
import { getReadContract, getContractWith } from "../lib/chain.js";

// Shared wallet + contract state for the whole app.
const WalletContext = createContext(null);

export function WalletProvider({ children }) {
  const [address, setAddress] = useState(null);
  const [role, setRole] = useState("None");
  const [signer, setSigner] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  // Read-only contract (public RPC). Built once; works with no wallet.
  const readContract = useMemo(() => getReadContract(), []);

  // Write contract: only exists once a wallet is connected.
  const writeContract = useMemo(
    () => (signer ? getContractWith(signer) : null),
    [signer]
  );

  const loadRole = useCallback(
    async (addr) => {
      try {
        const r = await readContract.getRoleOf(addr);
        setRole(r);
      } catch {
        setRole("None");
      }
    },
    [readContract]
  );

  const connect = useCallback(async () => {
    setConnecting(true);
    setError("");
    try {
      const { signer: s, address: addr } = await connectWallet();
      setSigner(s);
      setAddress(addr);
      await loadRole(addr);
    } catch (err) {
      setError(err.message || "Could not connect the wallet.");
    } finally {
      setConnecting(false);
    }
  }, [loadRole]);

  // React when the user switches accounts in MetaMask.
  useEffect(() => {
    onAccountChange(async (newAddr) => {
      if (!newAddr) {
        setAddress(null);
        setSigner(null);
        setRole("None");
        return;
      }
      // Rebuild the signer for the new account.
      try {
        const { signer: s, address: addr } = await connectWallet();
        setSigner(s);
        setAddress(addr);
        await loadRole(addr);
      } catch {
        /* ignore; user can reconnect */
      }
    });
  }, [loadRole]);

  const value = {
    address,
    role,
    connected: Boolean(address),
    connecting,
    error,
    connect,
    readContract,
    writeContract,
    refreshRole: () => address && loadRole(address),
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}
