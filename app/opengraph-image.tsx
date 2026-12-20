import { ImageResponse } from "next/og";

export const alt =
  "SecSheet — fill security questionnaires locally from your SOC 2, with citations";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px",
          background: "#090B0F",
          color: "#F4F6FA",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, color: "#2DD4BF" }}>
          [ SecSheet ]
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 64,
            fontWeight: 700,
            lineHeight: 1.15,
            marginTop: 28,
          }}
        >
          Fill 300-row security questionnaires locally from your SOC 2.
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 30,
            color: "#A7B0C0",
            marginTop: 28,
          }}
        >
          Exact citations. Amber flags instead of guesses. Zero cloud uploads.
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 26,
            color: "#F5C451",
            marginTop: 44,
          }}
        >
          secsheet.ayofe.space — Fair-Source, free to run
        </div>
      </div>
    ),
    size,
  );
}
