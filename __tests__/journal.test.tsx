/**
 * Spec 0019 — Journal (routes `/journal` + `/journal/:id`), Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0019-journal.md):
 *  AC1: 5 articles render; featured article in the split; category chips filter.
 *  AC2: Reader shows hero, byline, body, 3 related articles.
 *  AC3: Verbatim copy; responsive 360/460/720px.
 *
 * Test / verify plan:
 *  - Component test: feed renders + filter narrows, featured present,
 *    reader renders body + related.
 *
 * Tests render the feed surface (JournalFeed) and the reader surface
 * (ArticleReader) directly, plus the composed async server pages (JournalPage /
 * ArticlePage), binding to the SM_API seam (NOT a hard-coded count) — the mock
 * feed is the 5-item SM_ARTICLES, j1 featured.
 *
 * NOTE (per dev handoff + journal.jsx source of truth): the prototype renders a
 * FIXED body for every article (SMArticle has no per-article body field). We
 * assert the verbatim body prose / pull-quote render — not per-article-unique
 * text. Test files only — never edits implementation or designs/.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

import { JournalFeed } from "@/app/journal/JournalFeed";
import { ArticleCard } from "@/app/journal/ArticleCard";
import { ArticleReader } from "@/app/journal/[id]/ArticleReader";
import JournalPage from "@/app/journal/page";
import ArticlePage from "@/app/journal/[id]/page";
import { SM_API, SM_ARTICLES, type SMArticle } from "@/lib/sm-api";
import { getArticle, getRelated } from "@/app/journal/journal-api";

afterEach(cleanup);

// Canonical mock feed (transcribed from designs/components/journal.jsx).
const FEATURE = SM_ARTICLES[0]; // j1 — "Dyeing in the dark…"

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — 5 articles render; featured in the split; category chips filter.
 * Verify plan: feed renders + filter narrows, featured present.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — feed renders all 5 articles (featured split + 4-card grid)", () => {
  it("renders all 5 article titles from the SM_API seam (feature + 4 grid)", async () => {
    const articles = await SM_API.getArticles();
    expect(articles).toHaveLength(5); // bind to the seam, not a hard 5
    render(<JournalFeed articles={articles} />);
    for (const a of articles) {
      expect(screen.getByText(a.title)).toBeInTheDocument();
    }
  });

  it("renders 5 links total: 1 featured split + 4 grid cards (all → /journal/:id)", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(5);
    const hrefs = links.map((l) => l.getAttribute("href")).sort();
    expect(hrefs).toEqual([
      "/journal/j1",
      "/journal/j2",
      "/journal/j3",
      "/journal/j4",
      "/journal/j5",
    ]);
  });

  it("the featured (split) article is the first SM_ARTICLE (j1) tagged 'Featured'", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    // The "Featured" tag sits inside the feature split, alongside j1's title.
    expect(screen.getByText("Featured")).toBeInTheDocument();
    const featuredLink = screen
      .getByText(FEATURE.title)
      .closest("a") as HTMLAnchorElement;
    expect(featuredLink.getAttribute("href")).toBe(`/journal/${FEATURE.id}`);
    expect(within(featuredLink).getByText("Featured")).toBeInTheDocument();
    // The feature split shows author · date byline for j1.
    expect(within(featuredLink).getByText(/Tshepo Seleke · 02 Jun 2026/)).toBeInTheDocument();
  });

  it("the 4 grid cards are j2–j5 (the feature is excluded from the grid on All)", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    // j1 appears once (the split) — its title is NOT duplicated in the grid.
    expect(screen.getAllByText(FEATURE.title)).toHaveLength(1);
    // The other four titles each render once in the grid.
    for (const a of articles.slice(1)) {
      expect(screen.getAllByText(a.title)).toHaveLength(1);
    }
  });
});

describe("AC1 — masthead renders category chips with live counts", () => {
  it("renders the 5 journal category chips with counts over the feed", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    expect(screen.getByRole("tab", { name: /All \(5\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Process \(2\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /People \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Culture \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Drop 002 \(1\)/ })).toBeInTheDocument();
  });

  it("defaults to 'All' selected", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

describe("AC1 — category chips filter the grid (featured split hidden off 'All')", () => {
  it("clicking 'Process' narrows the grid to j1 + j4 and hides the feature split", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    fireEvent.click(screen.getByRole("tab", { name: /Process/ }));

    // Feature split is gone (no "Featured" tag) once off "All".
    expect(screen.queryByText("Featured")).toBeNull();

    // Grid shows exactly the 2 Process articles → 2 links.
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links.map((l) => l.getAttribute("href")).sort()).toEqual([
      "/journal/j1",
      "/journal/j4",
    ]);
    expect(screen.getByText("Dyeing in the dark: how Shadow Cell got its colour")).toBeInTheDocument();
    expect(screen.getByText("The 480gsm question")).toBeInTheDocument();
    // A non-Process article is not present.
    expect(screen.queryByText("On restraint — a studio talk")).toBeNull();
  });

  it("clicking 'People' narrows to exactly j2 (one card)", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    fireEvent.click(screen.getByRole("tab", { name: /People/ }));
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/journal/j2");
  });

  it("clicking 'Drop 002' narrows to exactly j3 (display value, not 'Drop002')", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    fireEvent.click(screen.getByRole("tab", { name: /Drop 002/ }));
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/journal/j3");
  });

  it("returning to 'All' restores the feature split + 4-card grid (5 links)", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    fireEvent.click(screen.getByRole("tab", { name: /People/ }));
    expect(screen.getAllByRole("link")).toHaveLength(1);
    fireEvent.click(screen.getByRole("tab", { name: /All/ }));
    expect(screen.getByText("Featured")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(5);
  });

  it("a category with no stories shows the empty state, not a stale grid", () => {
    // Feed without any 'Culture' article → selecting Culture yields empty.
    const noCulture = SM_ARTICLES.filter((a) => a.category !== "Culture");
    render(<JournalFeed articles={noCulture} />);
    fireEvent.click(screen.getByRole("tab", { name: /Culture/ }));
    expect(screen.getByText(/No stories in .Culture. yet/)).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — ArticleCard links to /journal/:id and shows category·read + byline.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — ArticleCard links to /journal/:id with meta + byline", () => {
  it("renders title, category·read kicker, byline, and a link to /journal/:id", () => {
    const a: SMArticle = SM_ARTICLES[1]; // j2
    render(<ArticleCard article={a} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(`/journal/${a.id}`);
    expect(within(link).getByText(a.title)).toBeInTheDocument();
    expect(within(link).getByText(`${a.category} · ${a.read}`)).toBeInTheDocument();
    expect(within(link).getByText(`${a.author} · ${a.date}`)).toBeInTheDocument();
  });

  it("hover-scales the card image and restores on leave (transform toggles)", () => {
    const a = SM_ARTICLES[1];
    render(<ArticleCard article={a} />);
    const link = screen.getByRole("link");
    const img = link.querySelector("img") as HTMLImageElement;
    expect(img).toHaveStyle({ transform: "scale(1)" });
    fireEvent.mouseEnter(link);
    expect(img).toHaveStyle({ transform: "scale(1.05)" });
    fireEvent.mouseLeave(link);
    expect(img).toHaveStyle({ transform: "scale(1)" });
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 — Reader shows hero, byline (author · date · read), body, 3 related.
 * Verify plan: reader renders body + related.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 — reader renders hero, byline, body, and 3 related", () => {
  async function renderReader(id = "j1") {
    const article = (await getArticle(id)) as SMArticle;
    const related = await getRelated(id, 3);
    render(<ArticleReader article={article} related={related} />);
    return { article, related };
  }

  it("renders the hero: kicker (category · kicker) + the article title as <h1>", async () => {
    const { article } = await renderReader("j1");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe(article.title);
    expect(
      screen.getByText(`${article.category} · ${article.kicker}`),
    ).toBeInTheDocument();
  });

  it("renders the hero image (full-bleed) for the article", async () => {
    const { article } = await renderReader("j1");
    const imgs = Array.from(document.querySelectorAll("img")) as HTMLImageElement[];
    expect(imgs.some((i) => i.getAttribute("src") === article.image)).toBe(true);
  });

  it("renders the byline: author, date, and '<read> read'", async () => {
    const { article } = await renderReader("j1");
    expect(screen.getByText(article.author)).toBeInTheDocument();
    expect(screen.getByText(article.date)).toBeInTheDocument();
    expect(screen.getByText(`${article.read} read`)).toBeInTheDocument();
  });

  it("byline for a different article reflects that article's meta (j5)", async () => {
    const { article } = await renderReader("j5");
    expect(article.author).toBe("Guest — N. Dlamini");
    expect(screen.getByText("Guest — N. Dlamini")).toBeInTheDocument();
    expect(screen.getByText("12 May 2026")).toBeInTheDocument();
    expect(screen.getByText("8 min read")).toBeInTheDocument();
  });

  it("renders the body prose (verbatim Shadow Cell field-notes paragraphs)", async () => {
    await renderReader("j1");
    expect(
      screen.getByText(/We started with a refusal\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/By the fourth bath the fabric had stopped reflecting/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The final run is numbered to 120\./),
    ).toBeInTheDocument();
  });

  it("renders the article excerpt as the body lede", async () => {
    const { article } = await renderReader("j1");
    expect(screen.getByText(article.excerpt)).toBeInTheDocument();
  });

  it("renders the 'Keep reading' rail with exactly 3 related article links", async () => {
    await renderReader("j1");
    const keep = screen.getByText("Keep reading");
    // The related rail follows the "Keep reading" kicker; assert 3 links to OTHER articles.
    const relatedLinks = screen
      .getAllByRole("link")
      .filter((l) => {
        const href = l.getAttribute("href") || "";
        return href.startsWith("/journal/") && href !== "/journal/j1";
      });
    expect(relatedLinks).toHaveLength(3);
    expect(keep).toBeInTheDocument();
  });

  it("the 3 related articles exclude the current article (no self-link)", async () => {
    await renderReader("j1");
    const hrefs = screen
      .getAllByRole("link")
      .map((l) => l.getAttribute("href"));
    // The related rail links (/journal/jX) never point at the current article.
    const relatedHrefs = hrefs.filter(
      (h) => h?.startsWith("/journal/") && h !== "/journal",
    );
    expect(relatedHrefs).not.toContain("/journal/j1");
    // Exactly one bare back-link to the feed ("/journal").
    expect(hrefs.filter((h) => h === "/journal").length).toBe(1);
  });

  it("renders a back link to the feed (/journal)", async () => {
    await renderReader("j1");
    const back = screen
      .getAllByRole("link")
      .find((l) => l.getAttribute("href") === "/journal");
    expect(back).toBeDefined();
    expect(back?.textContent).toContain("The Journal");
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — Verbatim copy (masthead, byline, pull-quote, date format).
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — verbatim masthead copy", () => {
  it("renders the masthead kicker 'The Journal — Vol. 01'", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    expect(screen.getByText("The Journal — Vol. 01")).toBeInTheDocument();
  });

  it("renders the masthead headline 'Notes from the studio'", async () => {
    const articles = await SM_API.getArticles();
    const { container } = render(<JournalFeed articles={articles} />);
    const h1 = container.querySelector("h1") as HTMLElement;
    // The <br> collapses in textContent: "Notes fromthe studio".
    expect(h1.textContent).toContain("Notes from");
    expect(h1.textContent).toContain("the studio");
  });

  it("renders the verbatim masthead standfirst", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    expect(
      screen.getByText(
        /Process, people and the thinking behind each release\. Published when there's something worth saying — not before\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("AC3 — verbatim reader copy (pull-quote + body close)", () => {
  async function renderReader(id = "j1") {
    const article = (await getArticle(id)) as SMArticle;
    const related = await getRelated(id, 3);
    render(<ArticleReader article={article} related={related} />);
  }

  it("renders the verbatim pull-quote blockquote", async () => {
    await renderReader("j1");
    expect(
      screen.getByText(
        /If you can still read the cloth, you haven't gone far enough\./,
      ),
    ).toBeInTheDocument();
  });

  it("renders the 'Keep reading' rail kicker verbatim", async () => {
    await renderReader("j1");
    expect(screen.getByText("Keep reading")).toBeInTheDocument();
  });
});

describe("AC3 — date display format (DD Mon YYYY) carried verbatim into the UI", () => {
  const FMT = /^\d{2} [A-Z][a-z]{2} \d{4}$/; // "02 Jun 2026"

  it("feed bylines show every date in the 'DD Mon YYYY' format", async () => {
    const articles = await SM_API.getArticles();
    render(<JournalFeed articles={articles} />);
    for (const a of articles) {
      expect(a.date).toMatch(FMT);
    }
    // The featured split byline carries j1's exact date string.
    expect(screen.getByText(/02 Jun 2026/)).toBeInTheDocument();
  });

  it("reader byline shows the date verbatim ('12 May 2026' for j5)", async () => {
    const article = (await getArticle("j5")) as SMArticle;
    const related = await getRelated("j5", 3);
    render(<ArticleReader article={article} related={related} />);
    expect(screen.getByText("12 May 2026")).toBeInTheDocument();
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — Responsive 360 / 460 / 720px (mobile-first breakpoints).
 * The feed + reader ship an inline <style> layer with these breakpoints.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — responsive feed (stack @360 / cards @460 / split + 2-up @720)", () => {
  function styleText(container: HTMLElement) {
    return Array.from(container.querySelectorAll("style"))
      .map((s) => s.textContent || "")
      .join("\n");
  }

  it("base (~360px): feature split + card grid are single-column", async () => {
    const articles = await SM_API.getArticles();
    const { container } = render(<JournalFeed articles={articles} />);
    const css = styleText(container).replace(/\s+/g, " ");
    const base = css.slice(0, css.indexOf("@media"));
    // featured split base = one column
    expect(base).toMatch(/\.sm-journal-feature \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/);
    // grid base = one column
    expect(base).toMatch(/\.sm-journal-grid \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("460px breakpoint: article cards go thumb | text (2-col card)", async () => {
    const articles = await SM_API.getArticles();
    const { container } = render(<JournalFeed articles={articles} />);
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(min-width: 460px\)/);
    expect(css).toMatch(/@media \(min-width: 460px\) \{[^}]*\.sm-article-card \{ grid-template-columns: 160px minmax\(0, 1fr\)/);
  });

  it("720px breakpoint: feature split is 1.3fr|1fr and grid is 2-up", async () => {
    const articles = await SM_API.getArticles();
    const { container } = render(<JournalFeed articles={articles} />);
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(min-width: 720px\)/);
    expect(css).toMatch(/\.sm-journal-feature \{ grid-template-columns: minmax\(0, 1\.3fr\) minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.sm-journal-grid \{ grid-template-columns: repeat\(2, 1fr\)/);
  });

  it("honours prefers-reduced-motion (disables card image transition)", async () => {
    const articles = await SM_API.getArticles();
    const { container } = render(<JournalFeed articles={articles} />);
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});

describe("AC3 — responsive reader (1-up @360 / 2-up @460 / 3-up @720 related rail)", () => {
  async function renderReader() {
    const article = (await getArticle("j1")) as SMArticle;
    const related = await getRelated("j1", 3);
    return render(<ArticleReader article={article} related={related} />);
  }
  function styleText(container: HTMLElement) {
    return Array.from(container.querySelectorAll("style"))
      .map((s) => s.textContent || "")
      .join("\n");
  }

  it("base (~360px): related rail is single-column", async () => {
    const { container } = await renderReader();
    const css = styleText(container).replace(/\s+/g, " ");
    const base = css.slice(0, css.indexOf("@media"));
    expect(base).toMatch(/\.sm-reader-more-grid \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("460px: related rail goes 2-up", async () => {
    const { container } = await renderReader();
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(min-width: 460px\) \{[^}]*\.sm-reader-more-grid \{ grid-template-columns: repeat\(2, 1fr\)/);
  });

  it("720px: related rail goes 3-up", async () => {
    const { container } = await renderReader();
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/\.sm-reader-more-grid \{ grid-template-columns: repeat\(3, 1fr\)/);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Composition — async server pages bind to the seam.
 * ──────────────────────────────────────────────────────────────────────── */
describe("JournalPage (async server component) composes the feed from the seam", () => {
  it("renders the masthead + all 5 articles + chips bound to SM_API.getArticles()", async () => {
    const el = await JournalPage();
    render(el);
    expect(screen.getByText("The Journal — Vol. 01")).toBeInTheDocument();
    const articles = await SM_API.getArticles();
    for (const a of articles) {
      expect(screen.getByText(a.title)).toBeInTheDocument();
    }
    expect(screen.getByRole("tab", { name: /All \(5\)/ })).toBeInTheDocument();
    expect(screen.getByText("Featured")).toBeInTheDocument();
  });
});

describe("ArticlePage (async server component) resolves the article + related", () => {
  it("renders the reader (hero + body + 3 related) for a valid id (j2)", async () => {
    const el = await ArticlePage({ params: Promise.resolve({ id: "j2" }) });
    render(el);
    const article = (await getArticle("j2")) as SMArticle;
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(article.title);
    expect(screen.getByText(article.author)).toBeInTheDocument();
    expect(screen.getByText("Keep reading")).toBeInTheDocument();
    // body prose present
    expect(screen.getByText(/We started with a refusal\./)).toBeInTheDocument();
    // 3 related links to other articles
    const relatedLinks = screen
      .getAllByRole("link")
      .filter((l) => {
        const h = l.getAttribute("href") || "";
        return h.startsWith("/journal/") && h !== "/journal/j2";
      });
    expect(relatedLinks).toHaveLength(3);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 (edge) — Unknown id → graceful not-found (no throw), with a way back.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 edge — unknown id renders a graceful not-found (does not throw)", () => {
  it("renders a 404 panel for an unknown id without throwing", async () => {
    let el: React.ReactElement | undefined;
    await expect(
      (async () => {
        el = await ArticlePage({ params: Promise.resolve({ id: "j999" }) });
      })(),
    ).resolves.not.toThrow();
    render(el!);
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Story not found" }),
    ).toBeInTheDocument();
    // Provides a route back to the feed (no reader hero/body rendered).
    const back = screen
      .getAllByRole("link")
      .find((l) => l.getAttribute("href") === "/journal");
    expect(back).toBeDefined();
    expect(screen.queryByText("Keep reading")).toBeNull();
  });

  it("a product id (not an article) also yields the not-found panel", async () => {
    const el = await ArticlePage({ params: Promise.resolve({ id: "p1" }) });
    render(el);
    expect(screen.getByRole("heading", { name: "Story not found" })).toBeInTheDocument();
  });

  it("the journal-api seam resolves a known id and null for an unknown id", async () => {
    expect((await getArticle("j3"))?.id).toBe("j3");
    expect(await getArticle("nope")).toBeNull();
    // getRelated excludes the source and caps at 3.
    const related = await getRelated("j1", 3);
    expect(related).toHaveLength(3);
    expect(related.map((a) => a.id)).not.toContain("j1");
  });
});
