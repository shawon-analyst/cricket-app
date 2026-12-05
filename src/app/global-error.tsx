"use client";

import * as React from "react";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  React.useEffect(() => {
    console.error("[global-error]", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          background: "#06090f",
          color: "#e8eef8",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "520px",
            border: "1px solid #2b3a52",
            borderRadius: "24px",
            background: "#0b111c",
            padding: "32px",
            textAlign: "center",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "22px" }}>
            The app couldn&apos;t start.
          </h1>
          <p
            style={{
              margin: "12px 0 24px",
              color: "#8b9ab3",
              fontSize: "14px",
              lineHeight: 1.6,
            }}
          >
            An unexpected error interrupted this page. Your session and saved
            data are unchanged.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              border: 0,
              borderRadius: "12px",
              background: "#c8ff4d",
              color: "#0a0f16",
              cursor: "pointer",
              fontSize: "14px",
              fontWeight: 700,
              padding: "12px 20px",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
