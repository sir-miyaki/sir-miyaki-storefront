// Seals stored PayFast passphrases again with the current key. Runs once when
// the server starts (instrumentation.ts), so after DATA_ENCRYPTION_KEY is set
// every passphrase moves off the AUTH_SECRET key on the next deploy.
// A value that doesn't open is left exactly as it is, never wiped.
import { prisma } from "@/lib/db";
import { currentSealVersion, decryptSecret, encryptSecret } from "@/lib/crypto";

export interface ResealResult {
  resealed: number;
  unreadable: number;
  /** Passphrases sealed with DATA_ENCRYPTION_KEY while that key isn't set. */
  waitingForKey: number;
}

export async function resealStoredSecrets(): Promise<ResealResult> {
  const result: ResealResult = { resealed: 0, unreadable: 0, waitingForKey: 0 };
  if (currentSealVersion() !== "v2") {
    // The key was set once and is gone now (removed secret, renamed secret, or
    // an older image): those stores can't take payments until it's back.
    result.waitingForKey = await prisma.store.count({ where: { payfastPassphrase: { startsWith: "v2:" } } });
    return result;
  }
  const stores = await prisma.store.findMany({
    where: { payfastPassphrase: { startsWith: "v1:" } },
    select: { id: true, payfastPassphrase: true },
  });
  for (const store of stores) {
    const plain = decryptSecret(store.payfastPassphrase);
    if (plain === null) {
      result.unreadable += 1;
      continue;
    }
    // Only replace the exact value we read, so a save that lands meanwhile wins.
    const done = await prisma.store.updateMany({
      where: { id: store.id, payfastPassphrase: store.payfastPassphrase },
      data: { payfastPassphrase: encryptSecret(plain) },
    });
    result.resealed += done.count;
  }
  return result;
}
