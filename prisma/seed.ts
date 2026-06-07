// Sir Miyaki — database seed.
// Spec 0001: placeholder seed hook only. Real seed data arrives in spec 0003.
import prisma from "../lib/db";

async function main() {
  // No models yet (spec 0002) and no seed rows (spec 0003).
  // The hook exists so `npm run db:seed` is wired from day one.
  console.log("Seed placeholder — no data to insert yet (see spec 0003).");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
