import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppBoot from "@/components/AppBoot";
import AnalyticsBanner from "@/components/AnalyticsBanner";
import { DialogHost } from "@/components/ui/Dialog";
import { BOOT_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  title: "QuizzBook",
  description: "Le savoir devient un jeu.",
  appleWebApp: { capable: true, title: "QuizzBook", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-180.png" },
};
export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} /></head>
      <body className="min-h-dvh antialiased">
        {children}
        <AppBoot />
        <AnalyticsBanner />
        <DialogHost />
      </body>
    </html>
  );
}
