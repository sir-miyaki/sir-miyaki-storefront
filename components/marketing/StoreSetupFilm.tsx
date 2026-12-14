// The home page's "store being set up" film. It takes the place of the photo
// in the original "In motion" band and plays like the runway clip there: a
// short, silent loop in the same 9:16 rounded frame, with the same pause
// button. It's drawn in the page from the shop's own pieces (the seal, the
// sign-in field, ProductCard, SMButton, Tag), so there is no video to download.
//
// It plays only while it's on screen and the tab is showing. Visitors who ask
// for less motion or less data see every step listed in the same frame.
"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { Kicker, ProductCard, SMButton, SMIcon, Tag, type SMProduct } from "@/components/ui";
import { prefersStill } from "@/components/ui/RunwayLoop";
import styles from "./film.module.css";

/** How long each step stays on screen. */
export const SCENE_MS = 3400;

/** Two of the streetwear demo store's own products. */
const SHOWN: SMProduct[] = [
  {
    id: "meridian-tee",
    name: "Meridian Tee",
    collection: "Tops",
    price: 69000,
    cents: true,
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=400&q=70",
  },
  {
    id: "shadow-hoodie",
    name: "Shadow Hoodie",
    collection: "Tops",
    price: 185000,
    cents: true,
    tag: "New",
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=400&q=70",
  },
];

function Typed({ text }: { text: string }) {
  return (
    <span className={styles.typed} style={{ "--chars": text.length } as CSSProperties}>
      {text}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.field}>
      <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
      <div className={styles.box}>{children}</div>
    </div>
  );
}

export interface FilmScene {
  title: string;
  url: string;
  body: ReactNode;
}

/** The six steps, in order. Their titles also make the still list. */
export const SCENES: FilmScene[] = [
  {
    title: "Start your free trial",
    url: "kgosi.shop/signup",
    body: (
      <>
        <Kicker>Free trial</Kicker>
        <p className={styles.sceneTitle}>Start your store</p>
        <Field label="Email">
          <Typed text="hello@yourbrand.co.za" />
        </Field>
        <div className={styles.press}>
          <SMButton variant="solid" size="md">
            Start free trial
          </SMButton>
        </div>
      </>
    ),
  },
  {
    title: "Name your store",
    url: "kgosi.shop/yourname",
    body: (
      <>
        <Kicker>Store name</Kicker>
        <Field label="Your address">
          <span className={styles.prefix}>kgosi.shop/</span>
          <Typed text="yourname" />
        </Field>
        <div className={styles.pop} style={{ "--n": 4 } as CSSProperties}>
          <Tag tone="live">Yours</Tag>
        </div>
      </>
    ),
  },
  {
    title: "Add your products",
    url: "kgosi.shop/yourname",
    body: (
      <>
        <Kicker>Products</Kicker>
        <div className={styles.cards}>
          {SHOWN.map((p, n) => (
            <div key={p.id} className={styles.pop} style={{ "--n": n } as CSSProperties}>
              <ProductCard product={p} href="#" />
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    title: "Link your PayFast account",
    url: "payfast.co.za",
    body: (
      <>
        <Kicker>On PayFast&apos;s own page</Kicker>
        <div className={styles.payfast}>
          <span className={styles.prefix}>payfast.co.za</span>
          <p className={styles.sceneTitle} style={{ fontSize: 22 }}>
            Your PayFast account
          </p>
          <div className={styles.row}>
            <div className={styles.press}>
              <SMButton variant="outline" size="sm">
                Link account
              </SMButton>
            </div>
            <div className={styles.pop} style={{ "--n": 4 } as CSSProperties}>
              <Tag tone="live">Linked</Tag>
            </div>
          </div>
        </div>
        <Kicker style={{ fontSize: 10 }}>Money goes straight to you</Kicker>
      </>
    ),
  },
  {
    title: "Share it",
    url: "kgosi.shop/yourname",
    body: (
      <>
        <Kicker>Share your store</Kicker>
        <div className={styles.row}>
          {["WhatsApp", "Instagram", "Facebook"].map((name, n) => (
            <div key={name} className={styles.pop} style={{ "--n": n } as CSSProperties}>
              <SMButton variant="outline" size="sm" icon="share">
                {name}
              </SMButton>
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    title: "Your first order",
    url: "kgosi.shop/yourname",
    body: (
      <>
        <div className={styles.pop}>
          <Tag tone="voltage">New order</Tag>
        </div>
        <div className={styles.pop} style={{ "--n": 1 } as CSSProperties}>
          <div className={styles.cards} style={{ gridTemplateColumns: "1fr" }}>
            <ProductCard product={SHOWN[0]} href="#" layout="list" detail="1 ×" />
          </div>
        </div>
        <div className={styles.pop} style={{ "--n": 2 } as CSSProperties}>
          <Kicker style={{ fontSize: 10 }}>
            <SMIcon name="check" size={12} /> Paid through PayFast
          </Kicker>
        </div>
      </>
    ),
  },
];

const step = (i: number) => `Step ${String(i + 1).padStart(2, "0")}`;

function Bar({ url }: { url: string }) {
  return (
    <div className={styles.bar}>
      <KgosiSeal className={styles.seal} aria-hidden="true" />
      <span className={styles.url}>{url}</span>
    </div>
  );
}

export function StoreSetupFilm({ label = "A store being set up on Kgosi" }: { label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(true);
  const [onScreen, setOnScreen] = useState(false);
  const [tabShowing, setTabShowing] = useState(true);
  const [paused, setPaused] = useState(false);
  const [scene, setScene] = useState(0);
  const playing = !still && onScreen && tabShowing && !paused;

  useEffect(() => {
    if (prefersStill()) return;
    setStill(false);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (still || !el) return;
    if (typeof IntersectionObserver === "undefined") {
      setOnScreen(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) setOnScreen(entry.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [still]);

  useEffect(() => {
    const onChange = () => setTabShowing(document.visibilityState !== "hidden");
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => setScene((s) => (s + 1) % SCENES.length), SCENE_MS);
    return () => window.clearTimeout(t);
  }, [playing, scene]);

  const steps = (
    <ol className={still ? styles.list : styles.srOnly}>
      {SCENES.map((s, i) => (
        <li key={s.title}>
          <Kicker style={{ fontSize: 10 }}>{step(i)}</Kicker>
          <span className={styles.listTitle}>{s.title}</span>
        </li>
      ))}
    </ol>
  );

  if (still) {
    return (
      <div ref={ref} className={styles.frame} role="figure" aria-label={label} data-film="still">
        <div className={styles.screen}>
          <Bar url="kgosi.shop/yourname" />
          {steps}
        </div>
      </div>
    );
  }

  const now = SCENES[scene];
  const vars = {
    "--scenes": SCENES.length,
    "--scene-ms": `${SCENE_MS}ms`,
  } as CSSProperties;
  return (
    <div
      ref={ref}
      className={playing ? styles.frame : `${styles.frame} ${styles.paused}`}
      role="figure"
      aria-label={label}
      data-film={playing ? "playing" : "paused"}
      data-scene={scene}
      style={vars}
    >
      {steps}
      <div className={styles.screen} aria-hidden="true">
        <Bar url={now.url} />
        <div className={styles.stage} inert>
          {SCENES.map((s, i) => (
            <div
              key={s.title}
              className={i === scene ? `${styles.scene} ${styles.active}` : styles.scene}
            >
              {/* Mount only the step on screen, so its motion starts fresh each time. */}
              {i === scene ? s.body : null}
            </div>
          ))}
        </div>
        <div className={styles.foot}>
          <Kicker style={{ fontSize: 10 }}>{step(scene)}</Kicker>
          <p className={styles.footTitle}>{now.title}</p>
          <div className={styles.reel}>
            {SCENES.map((s, i) => (
              <span
                key={s.title}
                className={`${styles.reelBar} ${i < scene ? styles.reelDone : ""} ${i === scene ? styles.reelNow : ""}`}
              >
                <span key={i === scene ? `now-${scene}` : "bar"} className={styles.reelFill} />
              </span>
            ))}
          </div>
        </div>
      </div>
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? "Play the store set-up film" : "Pause the store set-up film"}
      >
        {paused ? "Play" : "Pause"}
      </button>
    </div>
  );
}

export default StoreSetupFilm;
