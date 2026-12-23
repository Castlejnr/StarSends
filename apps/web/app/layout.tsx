import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "StarSends: send money on WhatsApp",
  description: "Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you. Built on Stellar.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
