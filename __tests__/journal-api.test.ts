/**
 * Spec 0006 — Journal API (Backend).
 *
 * Adversarial acceptance suite for the editorial endpoints:
 *   GET /api/journal?category=  →  Article[]   (feed; body OMITTED)
 *   GET /api/journal/:id        →  Article      (reader; full body); 404 if missing
 *
 * Drives the route handlers directly (imports the GET exports and invokes them),
 * asserting status + JSON body shape against BACKEND.md §1 (Article) / §2 and the
 * prototype's contract (data.jsx SM_API.getArticles, SM_JOURNAL_CATEGORIES;
 * journal.jsx SM_ARTICLES shape + "02 Jun 2026" date format). Runs against the
 * seeded TEST DB (sir_miyaki_test: 5 articles j1–j5, j1 featured, j3 = Drop 002).
 * Test files only — never edits implementation.
 *
 * Source-of-truth cross-checks (read-only):
 *   designs/components/journal.jsx — SM_ARTICLES (j1–j5), date "02 Jun 2026"
 *   designs/components/data.jsx    — SM_CONFIG.api.articles, SM_API.getArticles,
 *                                    SM_JOURNAL_CATEGORIES (incl. "Drop 002"/"All")
 *   BACKEND.md §1 (Article interface), §2 (GET /api/journal + /:id contract)
 *   prisma/seed.ts                 — seeded article rows + placeholder body
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { GET as getJournal } from "@/app/api/journal/route";
import { GET as getArticle } from "@/app/api/journal/[id]/route";

// ── Response shapes (BACKEND.md §1 Article) ───────────────────────────────────
interface ArticleResponse {
  id: string;
  kicker: string;
  category: string;
  title: string;
  excerpt: string;
  body?: string;
  date: string;
  read: string;
  author: string;
  image: string;
  feature: boolean;
}
interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
}

// ── Tiny NextRequest stand-in (route only reads `nextUrl.searchParams`) ───────
function makeReq(category?: string) {
  const url = new URL("http://test.local/api/journal");
  if (category !== undefined) url.searchParams.set("category", category);
  return { nextUrl: url } as unknown as Parameters<typeof getJournal>[0];
}

async function callFeed(category?: string) {
  const res = await getJournal(makeReq(category));
  const body = (await res.json()) as ArticleResponse[] | ErrorEnvelope;
  return { status: res.status, body };
}

async function callDetail(id: string) {
  const res = await getArticle({} as never, {
    params: Promise.resolve({ id }),
  });
  const body = (await res.json()) as ArticleResponse | ErrorEnvelope;
  return { status: res.status, body };
}

// Canonical seed expectations (transcribed from prisma/seed.ts + journal.jsx).
const FEED_FIELDS = [
  "id",
  "kicker",
  "category",
  "title",
  "excerpt",
  "date",
  "read",
  "author",
  "image",
  "feature",
] as const;

const EXPECTED: Record<
  string,
  { category: string; title: string; author: string; read: string; date: string; feature: boolean }
> = {
  j1: { category: "Process", title: "Dyeing in the dark: how Shadow Cell got its colour", author: "Tshepo Seleke", read: "6 min", date: "02 Jun 2026", feature: true },
  j2: { category: "People", title: "On restraint — a studio talk", author: "Studio", read: "4 min", date: "28 May 2026", feature: false },
  j3: { category: "Drop 002", title: "Shadow Cell, shot at 5am", author: "Studio", read: "2 min", date: "24 May 2026", feature: false },
  j4: { category: "Process", title: "The 480gsm question", author: "Tshepo Seleke", read: "5 min", date: "19 May 2026", feature: false },
  j5: { category: "Culture", title: "Streetwear after the hype", author: "Guest — N. Dlamini", read: "8 min", date: "12 May 2026", feature: false },
};

const DB_URL = process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(
      `Refusing to run: DATABASE_URL must target the test DB (sir_miyaki_test). Got: ${DB_URL}`,
    );
  }
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — List returns 5 seeded articles; the featured article carries feature: true.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — feed returns the 5 seeded articles + feature flag", () => {
  it("GET /api/journal → 200 with a bare array of exactly 5 articles", async () => {
    const { status, body } = await callFeed();
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    expect(body as ArticleResponse[]).toHaveLength(5);
    expect(body).not.toHaveProperty("error");
  });

  it("returns exactly the five seeded ids j1–j5", async () => {
    const { body } = await callFeed();
    const ids = (body as ArticleResponse[]).map((a) => a.id).sort();
    expect(ids).toEqual(["j1", "j2", "j3", "j4", "j5"]);
  });

  it("only j1 is featured (feature: true); j2–j5 are feature: false", async () => {
    const { body } = await callFeed();
    const byId = Object.fromEntries((body as ArticleResponse[]).map((a) => [a.id, a.feature]));
    expect(byId.j1).toBe(true);
    expect(byId.j2).toBe(false);
    expect(byId.j3).toBe(false);
    expect(byId.j4).toBe(false);
    expect(byId.j5).toBe(false);
  });

  it("exactly one article in the feed carries feature: true", async () => {
    const { body } = await callFeed();
    const featured = (body as ArticleResponse[]).filter((a) => a.feature === true);
    expect(featured).toHaveLength(1);
    expect(featured[0].id).toBe("j1");
  });

  it("every feature value is a real boolean (never null/undefined)", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(typeof a.feature).toBe("boolean");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 (shape) — feed items match BACKEND.md §1 Article and OMIT body.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — feed shape matches §1 Article and omits body", () => {
  it("every feed item has the §1 byline + meta fields with string types", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(typeof a.id).toBe("string");
      expect(typeof a.kicker).toBe("string");
      expect(typeof a.category).toBe("string");
      expect(typeof a.title).toBe("string");
      expect(typeof a.excerpt).toBe("string");
      expect(typeof a.date).toBe("string");
      expect(typeof a.read).toBe("string");
      expect(typeof a.author).toBe("string");
      expect(typeof a.image).toBe("string");
    }
  });

  it("feed items do NOT include the body field (reader fetches it via /:id)", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(a).not.toHaveProperty("body");
    }
  });

  it("each feed item's meta equals the seeded contract values", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      const exp = EXPECTED[a.id];
      expect(exp, `unexpected article id ${a.id}`).toBeDefined();
      expect(a.category).toBe(exp.category);
      expect(a.title).toBe(exp.title);
      expect(a.author).toBe(exp.author);
      expect(a.read).toBe(exp.read);
      expect(a.feature).toBe(exp.feature);
    }
  });

  it("feed items expose only the §1 Article keys (no leaked DB-only columns)", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      for (const key of Object.keys(a)) {
        expect(FEED_FIELDS as readonly string[]).toContain(key);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — category filter narrows the feed correctly
//        (Process subset, People, Culture, Drop 002, and All/absent → all 5).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — category filter narrows the feed", () => {
  it("?category=Process → exactly j1 + j4", async () => {
    const { status, body } = await callFeed("Process");
    expect(status).toBe(200);
    const ids = (body as ArticleResponse[]).map((a) => a.id).sort();
    expect(ids).toEqual(["j1", "j4"]);
    for (const a of body as ArticleResponse[]) expect(a.category).toBe("Process");
  });

  it("?category=People → exactly j2", async () => {
    const { body } = await callFeed("People");
    const ids = (body as ArticleResponse[]).map((a) => a.id);
    expect(ids).toEqual(["j2"]);
  });

  it("?category=Culture → exactly j5", async () => {
    const { body } = await callFeed("Culture");
    const ids = (body as ArticleResponse[]).map((a) => a.id);
    expect(ids).toEqual(["j5"]);
  });

  it("?category=Drop 002 → exactly j3 (enum Drop002 ↔ display 'Drop 002')", async () => {
    const { status, body } = await callFeed("Drop 002");
    expect(status).toBe(200);
    const list = body as ArticleResponse[];
    expect(list.map((a) => a.id)).toEqual(["j3"]);
    // The contract/display category round-trips back to "Drop 002", never "Drop002".
    expect(list[0].category).toBe("Drop 002");
  });

  it("?category=All → all 5 articles (explicit All is a passthrough)", async () => {
    const { body } = await callFeed("All");
    expect((body as ArticleResponse[]).map((a) => a.id).sort()).toEqual([
      "j1", "j2", "j3", "j4", "j5",
    ]);
  });

  it("absent category (no query param) → all 5 articles", async () => {
    const { body } = await callFeed(undefined);
    expect(body as ArticleResponse[]).toHaveLength(5);
  });

  it("filtered feed still omits body", async () => {
    const { body } = await callFeed("Process");
    for (const a of body as ArticleResponse[]) {
      expect(a).not.toHaveProperty("body");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Invalid category → 400 VALIDATION (Zod rejects values outside the taxonomy).
// ─────────────────────────────────────────────────────────────────────────────
describe("Invalid category → 400 VALIDATION", () => {
  it("?category=Bogus → 400 with the standard error envelope", async () => {
    const { status, body } = await callFeed("Bogus");
    expect(status).toBe(400);
    const err = body as ErrorEnvelope;
    expect(err.error).toBeDefined();
    expect(err.error.code).toBe("VALIDATION");
    expect(typeof err.error.message).toBe("string");
  });

  it("?category=Drop002 (raw enum member, not the display value) → 400", async () => {
    // Only the display string "Drop 002" is a valid query value.
    const { status, body } = await callFeed("Drop002");
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });

  it("?category=process (wrong case) → 400 (enum is case-sensitive)", async () => {
    const { status } = await callFeed("process");
    expect(status).toBe(400);
  });

  it("rejected request returns NO article array (does not silently fall through to all)", async () => {
    const { body } = await callFeed("Bogus");
    expect(Array.isArray(body)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Detail includes full body + byline (author, date, read); plus category +
//        feature, all matching the seeded contract.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — detail returns the full article with body + byline", () => {
  it("GET /api/journal/j1 → 200 with the §1 Article shape", async () => {
    const { status, body } = await callDetail("j1");
    expect(status).toBe(200);
    const a = body as ArticleResponse;
    expect(a.id).toBe("j1");
    expect(a).not.toHaveProperty("error");
  });

  it("detail body is present and non-empty (the reader needs full copy)", async () => {
    const { body } = await callDetail("j1");
    const a = body as ArticleResponse;
    expect(a.body).toBeTruthy();
    expect(typeof a.body).toBe("string");
    expect((a.body ?? "").length).toBeGreaterThan(0);
  });

  it("detail carries the full byline: author, date, read", async () => {
    const { body } = await callDetail("j1");
    const a = body as ArticleResponse;
    expect(a.author).toBe(EXPECTED.j1.author);
    expect(a.read).toBe(EXPECTED.j1.read);
    expect(typeof a.date).toBe("string");
    expect(a.date.length).toBeGreaterThan(0);
  });

  it("detail carries category + feature flag (j1 → Process, feature true)", async () => {
    const { body } = await callDetail("j1");
    const a = body as ArticleResponse;
    expect(a.category).toBe(EXPECTED.j1.category);
    expect(a.feature).toBe(true);
  });

  it("detail of a non-featured article carries feature: false (j2)", async () => {
    const { body } = await callDetail("j2");
    expect((body as ArticleResponse).feature).toBe(false);
  });

  it("every seeded article (j1–j5) returns a non-empty body on detail", async () => {
    for (const id of ["j1", "j2", "j3", "j4", "j5"]) {
      const { status, body } = await callDetail(id);
      expect(status, `detail status for ${id}`).toBe(200);
      const a = body as ArticleResponse;
      expect(a.body, `body for ${id}`).toBeTruthy();
      expect((a.body ?? "").length, `body length for ${id}`).toBeGreaterThan(0);
    }
  });

  it("detail of the Drop 002 article (j3) round-trips category to 'Drop 002'", async () => {
    const { body } = await callDetail("j3");
    expect((body as ArticleResponse).category).toBe("Drop 002");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Unknown id → 404 with the standard error envelope.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — unknown id → 404 NOT_FOUND", () => {
  it("GET /api/journal/j999 → 404 with { error: { code, message } }", async () => {
    const { status, body } = await callDetail("j999");
    expect(status).toBe(404);
    const err = body as ErrorEnvelope;
    expect(err.error).toBeDefined();
    expect(err.error.code).toBe("NOT_FOUND");
    expect(typeof err.error.message).toBe("string");
  });

  it("404 response is NOT a partial/empty Article (no leaked fields)", async () => {
    const { body } = await callDetail("does-not-exist");
    expect(body).not.toHaveProperty("id");
    expect(body).not.toHaveProperty("body");
  });

  it("a product id (p1) is not a valid article → 404", async () => {
    const { status } = await callDetail("p1");
    expect(status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — Date stored ISO, returned in the prototype's display format
//        (journal.jsx: "02 Jun 2026" — DD Mon YYYY). Matches what 0019 expects.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — date returned in the prototype display format (DD Mon YYYY)", () => {
  const FMT = /^\d{2} [A-Z][a-z]{2} \d{4}$/; // "02 Jun 2026"

  it("every feed date matches the 'DD Mon YYYY' display pattern", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(a.date, `date for ${a.id}: ${a.date}`).toMatch(FMT);
    }
  });

  it("feed dates equal the exact prototype strings per article", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(a.date).toBe(EXPECTED[a.id].date);
    }
  });

  it("j1's date renders exactly '02 Jun 2026' (verbatim from journal.jsx)", async () => {
    const { body } = await callDetail("j1");
    expect((body as ArticleResponse).date).toBe("02 Jun 2026");
  });

  it("date is NOT a raw ISO/Date string (no 'T'/timezone leak)", async () => {
    const { body } = await callFeed();
    for (const a of body as ArticleResponse[]) {
      expect(a.date).not.toContain("T");
      expect(a.date).not.toContain("Z");
      expect(a.date).not.toContain("-");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contract — endpoints sit at SM_CONFIG.api.articles ("/api/journal") and the
//        feed is a bare array per SM_API.getArticles.
// ─────────────────────────────────────────────────────────────────────────────
describe("Contract — SM_API.getArticles shape", () => {
  it("feed is a bare array (no wrapper object), matching getArticles()", async () => {
    const { body } = await callFeed();
    expect(Array.isArray(body)).toBe(true);
  });

  it("detail is a single object (not an array)", async () => {
    const { body } = await callDetail("j2");
    expect(Array.isArray(body)).toBe(false);
    expect(typeof body).toBe("object");
  });
});
