"use client"

/**
 * Last line of defence: shown only if the root layout itself fails, so it
 * cannot rely on the app's fonts, styles or components.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-NG">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f7f7f7", color: "#001938" }}>
        <div style={{ maxWidth: 440, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <div style={{ height: 6, background: "linear-gradient(90deg,#680009,#002F67)", borderRadius: 3 }} />
          <h1 style={{ fontSize: 24, marginTop: 24 }}>Government College Ibadan Portal</h1>
          <p style={{ color: "#555" }}>The portal hit a problem and could not load. Please try again in a moment.</p>
          <button
            onClick={reset}
            style={{
              marginTop: 16,
              padding: "10px 20px",
              background: "#680009",
              color: "#fff",
              border: 0,
              borderRadius: 6,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {error.digest ? (
            <p style={{ marginTop: 24, fontFamily: "monospace", fontSize: 12, color: "#777" }}>Reference: {error.digest}</p>
          ) : null}
        </div>
      </body>
    </html>
  )
}
