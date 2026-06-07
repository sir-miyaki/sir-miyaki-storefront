import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { fontVariables, MATERIAL_SYMBOLS_HREF } from "./fonts";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";

export const metadata: Metadata = {
  title: "Sir Miyaki",
  description:
    "Sir Miyaki — numbered, limited streetwear drops from Johannesburg.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="miyaki" className={fontVariables}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={MATERIAL_SYMBOLS_HREF} />
      </head>
      <body>
        <div className="sm-app">
          <AnnouncementBar />
          <Header />
          <main className="sm-app__main">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
