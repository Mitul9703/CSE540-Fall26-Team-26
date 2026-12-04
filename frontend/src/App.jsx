import { Routes, Route } from "react-router-dom";
import TopNav from "./components/TopNav.jsx";
import MainApp from "./pages/MainApp.jsx";
import BatchDetail from "./pages/BatchDetail.jsx";
import VerifyPage from "./pages/VerifyPage.jsx";
import { CONTRACT_ADDRESS, NETWORK } from "./lib/chain.js";

export default function App() {
  return (
    <>
      <TopNav />
      <main className="container" style={{ paddingTop: 30, paddingBottom: 60, maxWidth: 1120 }}>
        <Routes>
          <Route path="/" element={<MainApp />} />
          <Route path="/batch/:id" element={<BatchDetail />} />
          <Route path="/verify" element={<VerifyPage />} />
        </Routes>
      </main>
      <footer className="container footnote" style={{ paddingBottom: 40, maxWidth: 1120 }}>
        Connected to the PharmaProvenance contract on {NETWORK}: <span className="mono">{CONTRACT_ADDRESS}</span>
      </footer>
    </>
  );
}
