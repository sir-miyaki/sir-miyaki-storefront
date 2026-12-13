// Runs once when the Next.js server starts (not during the build).
// The import sits inside the runtime check, as Next.js documents, so the
// database code is never bundled for the edge runtime.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { resealStoredSecrets } = await import("./lib/reseal");
      const { resealed, unreadable } = await resealStoredSecrets();
      if (resealed > 0) console.info(`stored secrets: moved ${resealed} PayFast passphrase(s) to DATA_ENCRYPTION_KEY`);
      if (unreadable > 0) {
        console.warn(`stored secrets: ${unreadable} PayFast passphrase(s) could not be opened and were left as they are`);
      }
    } catch (err) {
      // Never stop the server for this: it tries again at the next start.
      console.error("stored secrets: re-sealing skipped:", err instanceof Error ? err.name : "error");
    }
  }
}
