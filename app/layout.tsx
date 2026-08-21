import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ThumbForge — Miniaturas de YouTube en 4K",
  description: "Crea miniaturas horizontales y verticales en 4K, de forma privada y sin IA.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
