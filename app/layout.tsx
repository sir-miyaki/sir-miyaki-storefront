import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sir Miyaki",
  description:
    "Sir Miyaki — numbered, limited streetwear drops from Johannesburg.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="miyaki">
      <body>{children}</body>
    </html>
  );
}
