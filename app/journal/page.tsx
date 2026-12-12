// Sir Miyaki — Journal feed, route /journal (spec 0019).
// Server component fetches the editorial feed via the seam (SM_API.getArticles,
// mock today; real fetch in 0023) and hands it to the client feed surface,
// which owns the category filter + featured split. Ported from JournalPage in
// designs/components/journal.jsx.
import type { Metadata } from "next";
import { SM_API } from "@/lib/sm-api";
import { JournalFeed } from "./JournalFeed";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("The Journal"),
  description:
    `Notes from the studio. Process, people and the thinking behind each ${getBrand().name} release — published when there's something worth saying.`,
};

export default async function JournalPage() {
  const articles = await SM_API.getArticles();
  return <JournalFeed articles={articles} />;
}
