import type { Metadata } from "next";
import { KanaReferencePage } from "../_components/KanaReference";

export const metadata: Metadata = {
  title: "Hiragana Chart",
  description:
    "Complete hiragana chart with romaji, dakuten, handakuten, and yōon — learn all 107 characters with examples and practice.",
  alternates: { canonical: "/learn/hiragana" },
};

export default function HiraganaPage() {
  return <KanaReferencePage script="hiragana" />;
}
