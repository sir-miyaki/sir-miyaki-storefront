// Sir Miyaki — journal detail seam shim (route-local).
//
// Converged onto the canonical seam in spec 0023: SM_API.getArticle(id) now hits
// the real GET /api/journal/:id (DB-direct on the server, fetch() on the client)
// and returns the full Article incl. `body`. This shim simply re-exports it plus
// the route-local "Keep reading" related helper. Signatures unchanged.
import { SM_API, type SMArticle } from "@/lib/sm-api";

export async function getArticle(id: string): Promise<SMArticle | null> {
  return SM_API.getArticle(id);
}

export async function getRelated(id: string, limit = 3): Promise<SMArticle[]> {
  // The prototype's "Keep reading" = the other articles, capped at `limit`.
  const all = await SM_API.getArticles();
  return all.filter((a) => a.id !== id).slice(0, limit);
}
