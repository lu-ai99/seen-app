import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEEN — Your family's health history, never lost again",
  description: "Keep your whole family's health history in one place, across countries, ready for any doctor.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
