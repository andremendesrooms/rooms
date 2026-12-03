import Script from "next/script";
import { headers } from "next/headers";
import { getLanguage, getTranslator } from "@/lib/i18n-server";
import { LanguageProvider } from "@/components/LanguageProvider";
import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif, IBM_Plex_Mono } from "next/font/google";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });
const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
});
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-mono",
});

export async function generateMetadata(): Promise<Metadata> {
  const translate = await getTranslator();
  return {
    title: `André Mendes Rooms — ${translate("Imóveis em Londres")}`,
    icons: { icon: "/brand/andre-mendes-icon.svg" },
    description: translate(
      "Catálogo de imóveis em Londres para quem quer mudar ou está planejando chegar, com informações claras e contato direto.",
    ),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const translate = await getTranslator();
  const isAdmin = (await headers()).get("x-rooms-admin") === "true";
  const isSnapshot = process.env.CATALOG_REVIEW_SNAPSHOT === "1";
  const isReview = process.env.CATALOG_REVIEW_WITHOUT_MEDIA === "1";
  const analyticsEnabled = !isAdmin && !isReview && !isSnapshot &&
    process.env.ENABLE_WEBSITE_GTM === "1" && process.env.CONTEXT !== "deploy-preview";
  return (
    <html lang={(await getLanguage()) === "pt" ? "pt-BR" : await getLanguage()}>
      <body
        className={`${sans.variable} ${display.variable} ${mono.variable} bg-paper font-sans text-ink`}
      >
        {analyticsEnabled && (
          <Script id="website-gtm" strategy="afterInteractive">{`
            window.dataLayer = window.dataLayer || [];
            function gtag(){ window.dataLayer.push(arguments); }
            gtag('consent', 'default', {
              analytics_storage: 'denied', ad_storage: 'denied',
              ad_user_data: 'denied', ad_personalization: 'denied'
            });
            window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
            var tag = document.createElement('script');
            tag.async = true;
            tag.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-5QZ9FT6Z';
            document.head.appendChild(tag);
          `}</Script>
        )}
        <LanguageProvider language={await getLanguage()}>
          <Header />
          {process.env.NEXT_PUBLIC_PREVIEW_VISUAL_MODE === "1" && (
            <aside role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950">
              PRÉVIA DE TESTE — Amostra de 23 registros extraídos do catálogo de 18/11/2026. Preços e disponibilidade não confirmados. Sem fotos e sem reservas. Não é o site oficial.
            </aside>
          )}
          {isReview && (
            <aside role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950">
              {translate("Homologação da vitrine. A exibição de fotografias está pendente de validação.")}
            </aside>
          )}
          {isSnapshot && (
            <aside role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950">
              {translate("Prévia privada com fotos reais. Dados da conferência de 3 de dezembro de 2026.")}
            </aside>
          )}
          <main>{children}</main>
          <Footer />
        </LanguageProvider>
      </body>
    </html>
  );
}
