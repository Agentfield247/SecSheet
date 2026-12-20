import type { ReactNode } from "react";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

const SITE_URL = "https://secsheet.ayofe.space";
const TITLE = "SecSheet — Fill security questionnaires locally from your SOC 2";
const DESCRIPTION =
  "Local-first security questionnaire engine. SecSheet parses your SOC 2 and policy documents on your own machine, writes cited answers into the buyer's exact .xlsx cells, and flags missing controls in amber. Zero cloud uploads.";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "security questionnaire",
    "SOC 2",
    "vendor security assessment",
    "HECVAT",
    "security questionnaire automation",
    "local-first",
    "Fair-Source",
    "GRC",
    "trust center",
    "questionnaire filler",
  ],
  authors: [{ name: "Muhammed Bamidele", url: "https://ayofe.space" }],
  creator: "Muhammed Bamidele",
  publisher: "Built by Ayofe",
  alternates: { canonical: "/" },
  verification: { google: "bqhhccQrSEcyNY1aSyWpGLFD2CzBlxk9F7Zgkz1EcH0" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "SecSheet",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  category: "technology",
};

// Structured data: only facts visible on the page / in the public repo.
// No ratings, no invented claims. FAQPage is intentionally absent —
// the homepage has no FAQ section to mark up.
const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "SecSheet",
  url: SITE_URL,
  description: DESCRIPTION,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Security questionnaire automation",
  operatingSystem: "Windows, macOS, Linux (Node.js 20+)",
  softwareVersion: "0.1.0",
  license: "https://fsl.software/",
  isAccessibleForFree: true,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
    description:
      "Free to run locally under Fair-Source FSL-1.1-Apache-2.0. SecSheet Pro (hosted) is planned, not yet available.",
  },
  author: {
    "@type": "Person",
    name: "Muhammed Bamidele",
    url: "https://ayofe.space",
  },
  sameAs: ["https://github.com/Agentfield247/SecSheet"],
  featureList: [
    "Fills .xlsx and .csv security questionnaires from local SOC 2 and policy documents",
    "Exact page/section citations with verbatim evidence quotes",
    "Preserves workbook tabs, formulas, merged cells, and dropdown validations",
    "Amber human-review flags instead of guessed answers",
    "Optional local Ollama or bring-your-own-key AI, always labelled AI-answered",
    "No cloud uploads or telemetry by default",
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
        {children}
      </body>
    </html>
  );
}
