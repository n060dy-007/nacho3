import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Paper Mono, SIL Open Font License 1.1 (see fonts/OFL.txt)
const paperMono = localFont({
  src: "./fonts/PaperMono-Variable.woff2",
  weight: "100 800",
  variable: "--font-paper-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Baking Soda: AI model benchmarks | NaCHO3.org",
  description: "Benchmark scores for AI models across reasoning, knowledge, science, and coding.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffcf0" },
    { media: "(prefers-color-scheme: dark)", color: "#100f0f" },
  ],
};

const THEME_INIT = `(function(){try{var t=localStorage.getItem("nacho3-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${paperMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="flex min-h-full flex-col overflow-x-clip">{children}</body>
    </html>
  );
}
