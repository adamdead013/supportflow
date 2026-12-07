import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SupportFlow — Поддержка клиентов в одном потоке",
  description: "Удобное управление обращениями клиентов.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        <footer className="site-credit">
          <span>SupportFlow — проект для портфолио</span>
          <a href="https://t.me/kirhhhhi" target="_blank" rel="noreferrer">@kirhhhhi</a>
        </footer>
      </body>
    </html>
  );
}
