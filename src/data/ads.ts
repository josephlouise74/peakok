export interface Ad {
  id: string;
  image: string;
  alt: string;
  brand: string;
  title: string;
  description: string;
  ctaLabel: string;
  href?: string;
  sponsoredLabel: string;
}

export const SIDE_ADS: readonly Ad[] = [
  {
    id: "kana-sprint",
    image: "/ads/ad-kanasprint.jpg",
    alt: "KanaSprint ad: Master Hiragana in 7 days",
    brand: "KanaSprint",
    title: "Master Hiragana in 7 days",
    description: "Short daily reps. Real reading progress by next week.",
    ctaLabel: "Start free",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "kotoba-app",
    image: "/ads/ad-kotoba.jpg",
    alt: "Kotoba ad: Learn Japanese with daily speaking practice",
    brand: "Kotoba",
    title: "Speak Japanese daily",
    description: "AI conversation practice that fits your commute.",
    ctaLabel: "Try it free",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "study-planner",
    image: "/ads/ad-planner.jpg",
    alt: "Study Planner ad: Plan calmer Japanese study sessions",
    brand: "Study Planner",
    title: "Calmer study sessions",
    description: "Adaptive plans that respect your energy and schedule.",
    ctaLabel: "Get the app",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "paper-lantern",
    image: "/ads/ad-lantern.jpg",
    alt: "Paper Lantern Press ad: Kana notebooks and washi tape",
    brand: "Paper Lantern Press",
    title: "Kana notebooks & washi tape",
    description: "Hand-bound stationery for your Japanese practice.",
    ctaLabel: "Shop now",
    sponsoredLabel: "Sponsored",
  },
];
