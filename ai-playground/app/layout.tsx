import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PR Media AI Playground",
  description: "ChatGPT-style playground for PR and digital media analytics dashboards.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
