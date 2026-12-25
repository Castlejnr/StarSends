import type { ReactNode } from "react";
import "./globals.css";
import "./liquid-glass-nav.css";
import { Frame, PrefsProvider, themeScript } from "../components/ui";

export const metadata = {
  title: "StarSends: send money on WhatsApp",
  description: "Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you. Built on Stellar.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b1020" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7fb" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <PrefsProvider>
          <Frame>{children}</Frame>
        </PrefsProvider>
      </body>
    </html>
  );
}
