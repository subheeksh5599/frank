import Image from "next/image";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#05070f",
        color: "#e8ebf7",
        fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
        textAlign: "center",
        padding: 24,
      }}
    >
      <div>
        <Image alt="" height={84} src="/assets/404/icon.avif" style={{ imageRendering: "pixelated", margin: "0 auto" }} width={84} />
        <h1 style={{ fontSize: 22, fontWeight: 500, margin: "20px 0 8px" }}>Nothing is sealed here.</h1>
        <p style={{ opacity: 0.7, margin: 0 }}>This page does not exist.</p>
        <p style={{ marginTop: 20, display: "flex", gap: 16, justifyContent: "center" }}>
          <a href="/" style={{ color: "#b9c7ff" }}>
            Home
          </a>
          <a href="/dashboard" style={{ color: "#b9c7ff" }}>
            Open the console
          </a>
        </p>
      </div>
    </main>
  );
}
