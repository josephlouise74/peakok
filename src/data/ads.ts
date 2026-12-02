export interface Ad {
  id: string;
  image: string;
  alt: string;
  href?: string;
  sponsoredLabel: string;
}

export const SIDE_ADS: readonly Ad[] = [
  {
    id: "kana-sprint",
    image: "/ads/ad-1.svg",
    alt: "KanaSprint ad: Master Hiragana in 7 days",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "kotoba-app",
    image: "/ads/ad-2.svg",
    alt: "Kotoba ad: Learn Japanese with daily speaking practice",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "study-planner",
    image: "/ads/ad-3.svg",
    alt: "Study Planner ad: Plan calmer Japanese study sessions",
    sponsoredLabel: "Sponsored",
  },
  {
    id: "paper-lantern",
    image: "/ads/ad-4.svg",
    alt: "Paper Lantern Press ad: Kana notebooks and washi tape",
    sponsoredLabel: "Sponsored",
  },
];
