// Runs once when the Next.js server starts (not during the build).
// The import sits inside the runtime check, as Next.js documents, so the
// database code is never bundled for the edge runtime.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { resealStoredSecrets } = await import("./lib/reseal");
      const { resealed, unreadable, waitingForKey } = await resealStoredSecrets();
      if (resealed > 0) console.info(`stored secrets: moved ${resealed} PayFast passphrase(s) to DATA_ENCRYPTION_KEY`);
      if (unreadable > 0) {
        console.warn(`stored secrets: ${unreadable} PayFast passphrase(s) could not be opened and were left as they are`);
      }
      if (waitingForKey > 0) {
        console.error(
          `stored secrets: ${waitingForKey} PayFast passphrase(s) need DATA_ENCRYPTION_KEY, which is not set; ` +
            "those stores can't take payments until it is added back",
        );
      }
    } catch (err) {
      // Never stop the server for this: it tries again at the next start.
      console.error("stored secrets: re-sealing skipped:", err instanceof Error ? err.name : "error");
    }
    try {
      // Yesterday's visit tags go even if nobody visits a store today.
      const { pruneVisitTagsDaily } = await import("./lib/visits");
      await pruneVisitTagsDaily();
    } catch (err) {
      console.error("store visits: clearing old tags skipped:", err instanceof Error ? err.name : "error");
    }
    if (process.env.NODE_ENV !== "test" && !process.env.VITEST) {
      // Product photos never saved on a product go after a day.
      const { cleanUnsavedPhotos, PHOTO_CLEANUP_EVERY_MS } = await import("./lib/dashboard/product-photos");
      const sweep = () =>
        cleanUnsavedPhotos().catch((err: unknown) => {
          console.error("product photos: cleanup skipped:", err instanceof Error ? err.name : "error");
        });
      void sweep();
      setInterval(sweep, PHOTO_CLEANUP_EVERY_MS).unref();
    }
  }
}
