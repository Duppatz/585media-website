import PrivacyPolicy from "./pages/PrivacyPolicy";

function App() {
  if (window.location.pathname === "/privacy-policy") {
    return <PrivacyPolicy />;
  }

  return (
    <main style={{ position: "fixed", inset: 0, width: "100%", height: "100%", overflow: "hidden" }}>
      <iframe
        title="ODA Stay"
        src="/oda-stay-official.html"
        style={{ display: "block", width: "100%", height: "100%", border: 0 }}
        allow="clipboard-read; clipboard-write"
      />
    </main>
  );
}

export default App;
