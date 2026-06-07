// Sir Miyaki — journal detail seam shim (route-local).
//
// `lib/sm-api.ts` (the canonical seam) exposes SM_API.getArticles({category?})
// for the feed but no single-article method. The REST contract DOES define
// `GET /api/journal/:id` (SM_CONFIG.api.articles + "/:id"), so this shim resolves
// one article by id, mirroring the SM_API mock style: today it filters the
// in-memory feed; spec 0023 swaps ONLY this body for a real fetch — the
// signature is the integration contract and stays identical.
//
// Kept route-local (not in lib/sm-api.ts) because that file is owned elsewhere;
// when 0023 lands, this can fold into SM_API.getArticle with no caller change.
import { SM_API, type SMArticle } from "@/lib/sm-api";

export async function getArticle(id: string): Promise<SMArticle | null> {
  // return fetch(SM_CONFIG.api.articles + "/" + id).then((r) => r.json());
  const all = await SM_API.getArticles();
  return all.find((a) => a.id === id) ?? null;
}

export async function getRelated(id: string, limit = 3): Promise<SMArticle[]> {
  // The prototype's "Keep reading" = the other articles, capped at `limit`.
  const all = await SM_API.getArticles();
  return all.filter((a) => a.id !== id).slice(0, limit);
}
