// /dashboard/<slug>/share/story (owner only): the Instagram story picture as
// a PNG to save (SH-story-grocery, SH-story-kgosi). The store's name and its
// web address, in the store's colours. A plain GET changes nothing; the page
// counts it as sharing when the tile is pressed.
import { ImageResponse } from "next/og";
import { requireStoreAccess } from "@/lib/platform";
import { shownAddress, storeUrl } from "@/lib/dashboard/share";
import { STORY_HEIGHT, STORY_WIDTH, storyColours, storyFonts } from "@/lib/dashboard/story";

export const dynamic = "force-dynamic";

const MONO = "JetBrains Mono";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/share`);
  const c = storyColours(store);
  const picture = new ImageResponse(
    (
      <div style={{ width: STORY_WIDTH, height: STORY_HEIGHT, position: "relative", display: "flex", background: c.background }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 18, background: c.primary }} />
        <div style={{ position: "absolute", top: 210, left: 96, right: 96, display: "flex", flexDirection: "column", gap: 36 }}>
          <span style={{ fontFamily: MONO, fontWeight: 500, fontSize: 30, letterSpacing: 6, textTransform: "uppercase", color: c.accent }}>Shop online</span>
          <span style={{ fontFamily: "Instrument Serif", fontWeight: 400, fontSize: 132, lineHeight: 1.02, color: "#1E2A24" }}>{store.name}</span>
          <span style={{ width: 160, height: 4, background: c.accent }} />
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 420,
            background: c.primary,
            color: c.bandText,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 18,
            padding: "0 96px",
          }}
        >
          <span style={{ fontFamily: MONO, fontWeight: 500, fontSize: 28, letterSpacing: 5.6, textTransform: "uppercase", opacity: 0.8 }}>Find us at</span>
          {/* The design wraps with overflow-wrap: anywhere. Satori has no
              overflowWrap (it keeps only wordBreak), so break-all is the
              nearest it draws: a long address still breaks inside the band. */}
          <span style={{ fontFamily: MONO, fontWeight: 500, fontSize: 56, wordBreak: "break-all" }}>{shownAddress(storeUrl(store.slug))}</span>
        </div>
      </div>
    ),
    { width: STORY_WIDTH, height: STORY_HEIGHT, fonts: storyFonts() },
  );
  // Drawn in full before answering, so a drawing failure is a 500, not a
  // broken 200 that has already started.
  let png: ArrayBuffer;
  try {
    png = await picture.arrayBuffer();
  } catch {
    return new Response("The story picture could not be drawn.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }
  // Defence in depth: the slug is checked on save, but only [a-z0-9-] reaches the header.
  const fileSlug = store.slug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${fileSlug}-instagram-story.png"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
