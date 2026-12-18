import { ImageResponse } from "next/og";

export const alt = "Prompt Craft — Better first drafts, fewer retries";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#f7f7f4",
          padding: "72px",
          fontFamily: "sans-serif",
          borderTop: "16px solid #0f766e",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              backgroundColor: "#0f766e",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 700,
            }}
          >
            P
          </div>
          <span
            style={{
              fontSize: "30px",
              fontWeight: 700,
              color: "#0f172a",
              letterSpacing: "-0.02em",
            }}
          >
            Prompt Craft
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              fontSize: "64px",
              fontWeight: 700,
              lineHeight: 1.1,
              color: "#0f172a",
              letterSpacing: "-0.03em",
            }}
          >
            Better first drafts, fewer retries.
          </div>
          <div
            style={{
              fontSize: "30px",
              lineHeight: 1.4,
              color: "#334155",
              maxWidth: "960px",
            }}
          >
            Turn a rough idea into 3 clear, reusable prompts for study and work.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "16px",
            fontSize: "22px",
            fontWeight: 600,
            color: "#115e59",
          }}
        >
          <span>Quick · Detailed · Ask Me First</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
