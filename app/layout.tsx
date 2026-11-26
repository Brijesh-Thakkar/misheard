import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "misheard — how badly does AI mishear you?",
  description: "Say your name, college and one local word. Watch 5 speech-to-text AIs race to hear it.",
};

export const viewport: Viewport = { themeColor: "#0A0A0B", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
