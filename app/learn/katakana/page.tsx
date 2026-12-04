import type { Metadata } from "next";
import { KanaReferencePage } from "../_components/KanaReference";

export const metadata: Metadata = {
  title: "Katakana Chart",
  description:
    "Complete katakana chart with romaji, dakuten, and handakuten — learn all 72 characters with examples and practice.",
  alternates: { canonical: "/learn/katakana" },
};

export default function KatakanaPage() {
  return <KanaReferencePage script="katakana" />;
}
