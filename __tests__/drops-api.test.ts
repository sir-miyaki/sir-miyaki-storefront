/**
 * Spec 0005 — Drops API (Backend).
 *
 * Adversarial acceptance suite for the single list endpoint:
 *   GET /api/drops  →  Drop[]  (BACKEND.md §1 Drop shape)
 *
 * Drives the route handler directly (imports the GET export and invokes it),
 * asserting status + JSON body shape against BACKEND.md §1/§2 and the §3.3 drop
 * lifecycle. Runs against the seeded TEST DB (sir_miyaki_test: 3 drops —
 * d001 soldout, d002 live, d003 upcoming). Test files only — never edits impl.
 *
 * Source-of-truth cross-checks (read-only):
 *   designs/components/drops.jsx  — SM_DROPS ordering (d003 → d002 → d001) + shape
 *   designs/components/data.jsx   — SM_CONFIG.api.drops path, SM_API.getDrops()
 *   BACKEND.md §1 (Drop interface), §2 (GET /api/drops → Drop[]), §3.3 lifecycle
 *   prisma/seed.ts                — seeded drop rows + d003 target
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { GET as getDrops } from "@/app/api/drops/route";

interface DropResponse {
  id: string;
  n: string;
  title: string;
  status: string;
  target?: number;
  window: string;
  pieces: string;
  blurb: string;
  image: string;
}

async function callDrops() {
  const res = await getDrops();
  const body = (await res.json()) as DropResponse[];
  return { status: res.status, body };
}

// Canonical seed expectations (transcribed from prisma/seed.ts → the contract).
// d003.target is pinned to "2027-03-31T18:00:00+02:00" = 1806508800000 epoch ms.
const D003_TARGET_MS = new Date("2027-03-31T18:00:00+02:00").getTime(); // 1806508800000
const EXPECTED: Record<string, Omit<DropResponse, "target">> = {
  d003: {
    id: "d003", n: "003", title: "Concrete Bloom", status: "upcoming",
    window: "Opens 31 Mar 2027 · 18:00 SAST", pieces: "Numbered to 90",
    blurb: "Washed greys and a single bloom of colour. Our first foray into mid-weight nylon.",
    image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1000&q=80",
  },
  d002: {
    id: "d002", n: "002", title: "Shadow Cell", status: "live",
    window: "Live now · while stock lasts", pieces: "Numbered to 120",
    blurb: "Heavyweight loopback, garment-dyed to a shadow. The deepest black we've shipped.",
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80",
  },
  d001: {
    id: "d001", n: "001", title: "First Cut", status: "soldout",
    window: "Released 14 Mar 2026 · Archived", pieces: "Sold out · 80 pieces",
    blurb: "Where it started. Boxy tees, a single hoodie, and the embroidery that became our mark.",
    image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80",
  },
};
// Prototype ordering (drops.jsx SM_DROPS): newest chapter first.
const PROTOTYPE_ORDER = ["d003", "d002", "d001"];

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
// AC1 — Returns the 3 seeded drops with correct statuses
//        (d001 soldout, d002 live, d003 upcoming).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — 3 seeded drops with correct statuses", () => {
  it("GET /api/drops → 200 with an array of exactly 3 drops", async () => {
    const { status, body } = await callDrops();
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(3);
  });

  it("returns exactly the three seeded ids d001, d002, d003", async () => {
    const { body } = await callDrops();
    expect(body.map((d) => d.id).sort()).toEqual(["d001", "d002", "d003"]);
  });

  it("status per drop matches the seed: d001 soldout, d002 live, d003 upcoming", async () => {
    const { body } = await callDrops();
    const byId = Object.fromEntries(body.map((d) => [d.id, d.status]));
    expect(byId.d001).toBe("soldout");
    expect(byId.d002).toBe("live");
    expect(byId.d003).toBe("upcoming");
  });

  it("every status is one of the DropStatus union (upcoming|live|soldout)", async () => {
    const { body } = await callDrops();
    for (const d of body) {
      expect(["upcoming", "live", "soldout"]).toContain(d.status);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — upcoming drop includes a FUTURE target (epoch ms);
//        target is OMITTED for live/soldout drops (no countdown instant).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — upcoming drop has a numeric future target; others omit it", () => {
  it("d003 (upcoming) carries a numeric target equal to the seeded instant", async () => {
    const { body } = await callDrops();
    const d003 = body.find((d) => d.id === "d003")!;
    expect(typeof d003.target).toBe("number");
    expect(Number.isInteger(d003.target)).toBe(true);
    expect(d003.target).toBe(D003_TARGET_MS); // 1806508800000
  });

  it("d003 target is in the FUTURE relative to now (countdown is meaningful)", async () => {
    const { body } = await callDrops();
    const d003 = body.find((d) => d.id === "d003")!;
    // Seed pins to 31 Mar 2027 18:00 SAST; move it forward again once that date passes.
    expect(d003.target!).toBeGreaterThan(Date.now());
  });

  it("the live drop d002 does NOT carry a target key", async () => {
    const { body } = await callDrops();
    const d002 = body.find((d) => d.id === "d002")!;
    expect(d002).not.toHaveProperty("target");
  });

  it("the soldout drop d001 does NOT carry a target key", async () => {
    const { body } = await callDrops();
    const d001 = body.find((d) => d.id === "d001")!;
    expect(d001).not.toHaveProperty("target");
  });

  it("exactly one drop (the upcoming one) carries a target", async () => {
    const { body } = await callDrops();
    const withTarget = body.filter((d) => Object.prototype.hasOwnProperty.call(d, "target"));
    expect(withTarget).toHaveLength(1);
    expect(withTarget[0].id).toBe("d003");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — Shape matches BACKEND.md §1 Drop (id, n, title, status, target?, window,
//        pieces, blurb, image), with no extra leaked DB columns (e.g. totalPieces).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — each drop matches the BACKEND.md §1 Drop shape", () => {
  it("every drop has the required §1 string fields with correct types", async () => {
    const { body } = await callDrops();
    for (const d of body) {
      expect(typeof d.id).toBe("string");
      expect(typeof d.n).toBe("string");
      expect(typeof d.title).toBe("string");
      expect(typeof d.status).toBe("string");
      expect(typeof d.window).toBe("string");
      expect(typeof d.pieces).toBe("string");
      expect(typeof d.blurb).toBe("string");
      expect(typeof d.image).toBe("string");
    }
  });

  it("each drop's full payload equals the seeded contract values", async () => {
    const { body } = await callDrops();
    for (const d of body) {
      const expected = EXPECTED[d.id];
      expect(expected).toBeDefined();
      // Strip the optional target before comparing the §1 string fields.
      const { target, ...rest } = d;
      void target;
      expect(rest).toEqual(expected);
    }
  });

  it("does NOT leak DB-only columns (totalPieces) not in the §1 contract", async () => {
    const { body } = await callDrops();
    for (const d of body) {
      expect(d).not.toHaveProperty("totalPieces");
    }
  });

  it("no drop carries a null target (omitted, never null) — keeps the §1 optional clean", async () => {
    const { body } = await callDrops();
    for (const d of body) {
      // If present, target must be a number; null is not a valid §1 value.
      if (Object.prototype.hasOwnProperty.call(d, "target")) {
        expect(d.target).not.toBeNull();
        expect(typeof d.target).toBe("number");
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Contract / verify plan — ordering matches the prototype drops.jsx
//        (newest chapter first: d003 → d002 → d001). HTTP 200 + array contract.
// ─────────────────────────────────────────────────────────────────────────────
describe("Ordering & contract — matches prototype drops.jsx calendar order", () => {
  it("drops are returned newest-chapter-first: d003, d002, d001", async () => {
    const { body } = await callDrops();
    expect(body.map((d) => d.id)).toEqual(PROTOTYPE_ORDER);
  });

  it("chapter numbers descend (003 → 002 → 001), confirming the ordering rule", async () => {
    const { body } = await callDrops();
    const ns = body.map((d) => d.n);
    expect(ns).toEqual(["003", "002", "001"]);
    expect(ns).toEqual([...ns].sort((a, b) => Number(b) - Number(a)));
  });

  it("response is returned as a bare array (no wrapper), per the SM_API.getDrops contract", async () => {
    const { body } = await callDrops();
    expect(Array.isArray(body)).toBe(true);
    expect(body).not.toHaveProperty("error");
  });
});
