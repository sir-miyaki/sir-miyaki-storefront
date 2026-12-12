/**
 * The store shows no brand name but Kgosi. The old prototype brand's name must
 * not come back in anything the site serves: pages, components, data, seed or
 * public files. (Deploy folder, database and repository names are separate and
 * change with the repository rename.)
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const DIRS = ["app", "components", "lib", "prisma", "public"];
const OLD = new RegExp(["mi", "ya", "ki"].join(""), "i");

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?|css|json|md|prisma|sql|txt|svg|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("brand name", () => {
  it("no served file mentions the old brand", () => {
    const hits = DIRS.flatMap((d) => walk(path.join(ROOT, d)))
      .filter((f) => OLD.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(ROOT, f));
    expect(hits).toEqual([]);
  });
});
