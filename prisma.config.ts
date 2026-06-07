import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";

// The new Prisma config no longer auto-loads `.env`, so load it ourselves.
// Minimal parser (no dotenv dependency): only fills vars that aren't already set.
const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2];
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

// Prisma config (replaces the deprecated `package.json#prisma` block).
// Wires the seed hook to `prisma/seed.ts` via tsx.
export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
