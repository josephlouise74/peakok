import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const notoSansJp = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-kana",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Hiragana Click Quiz",
  description: "A minimalist hiragana matching quiz with forced and random practice modes.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#171717" },
  ],
};

const themeScript = `(function(){try{var raw=localStorage.getItem("hiragana-click-quiz:v1");var theme="system";if(raw){var data=JSON.parse(raw);if(data&&data.theme==="light"||data&&data.theme==="dark")theme=data.theme;}var root=document.documentElement;if(theme==="system"){root.removeAttribute("data-theme");root.style.colorScheme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}else{root.setAttribute("data-theme",theme);root.style.colorScheme=theme;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${inter.variable} ${notoSansJp.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
      </body>
    </html>
  );
}
