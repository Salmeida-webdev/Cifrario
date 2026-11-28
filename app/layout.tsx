import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cifrário | Conciliação e fluxo de caixa",
  description: "Demonstração de conciliação financeira, contas e planejamento de caixa com dados fictícios.",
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
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
