import { ImageResponse } from "next/og";

export const dynamic = "force-static";

export const alt = "Pekok Nihongo — learn Japanese with hiragana, katakana, and JLPT N5 kanji";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#f7f6f2",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: "24px" }}>
          <div style={{ fontSize: "96px", fontWeight: 800, color: "#171717", letterSpacing: "-2px" }}>
            Pekok
          </div>
          <div style={{ fontSize: "96px", fontWeight: 300, color: "#f97316" }}>
            Nihongo
          </div>
        </div>
        <div style={{ display: "flex", gap: "28px", marginTop: "36px", fontSize: "56px" }}>
          <span style={{ color: "#7c3aed" }}>あいうえお</span>
          <span style={{ color: "#0891b2" }}>アイウエオ</span>
          <span style={{ color: "#b45309" }}>漢字</span>
        </div>
        <div style={{ marginTop: "40px", fontSize: "34px", color: "#68645c", maxWidth: "900px" }}>
          Learn hiragana, katakana, and JLPT N5 kanji through study,
          speedrun, and survival modes.
        </div>
      </div>
    ),
    { ...size },
  );
}
