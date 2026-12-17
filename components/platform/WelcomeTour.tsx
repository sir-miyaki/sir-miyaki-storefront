"use client";
// A short welcome tour for a new store owner, shown once on the store overview.
// It opens as the original cart drawer, steps through the dashboard's real
// sections and lifts each one above the scrim with the original focus ring.
// Skip, Escape or Done closes it for good (remembered in this browser, per
// owner). Keyboard: focus moves into the tour, stays there while it is open,
// and goes back where it was when it closes.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Kicker } from "@/components/ui/Kicker";
import { SMButton } from "@/components/ui/SMButton";
import { prefersReducedMotion } from "@/components/motion/Reveal";
import styles from "./platform.module.css";

export interface TourStep {
  title: string;
  body: string;
  /** CSS selector of the part of the page this step points at. */
  target: string;
}

export function tourSteps(slug: string): TourStep[] {
  const base = `/dashboard/${slug}`;
  const link = (href: string) => `nav[aria-label="Sections"] a[href="${href}"]`;
  return [
    {
      title: "Add your products",
      body: "Products is where you add what you sell: the name, price, stock and photos. Your store shows them as soon as you save.",
      target: link(`${base}/products`),
    },
    {
      title: "Watch for orders",
      body: "Orders lists every order once PayFast confirms the payment. Open one to see what to send, then mark it as sent.",
      target: link(`${base}/orders`),
    },
    {
      title: "Link PayFast and set up your store",
      body: "Settings is where you link your own PayFast account so shoppers pay you directly, and where you set your store's look, contact details and delivery fee.",
      target: link(`${base}/settings`),
    },
    {
      title: "Share your store",
      body: "Share your store link on WhatsApp and Facebook in one tap, or copy it for your Instagram bio.",
      target: '[data-tour="share"]',
    },
    {
      title: "Your free trial and plan",
      body: "Billing shows your trial and plan. You add a card through PayFast's own page, nothing is charged until your trial ends, and you can cancel any time.",
      target: link(`${base}/billing`),
    },
  ];
}

export function tourKey(ownerId: string): string {
  return `kgosi-tour-seen:${ownerId}`;
}

/** True when this owner has already seen (or skipped) the tour here. A browser
 *  that won't keep the note never shows the tour, so it can't nag every visit. */
export function tourSeen(ownerId: string): boolean {
  try {
    return window.localStorage.getItem(tourKey(ownerId)) === "1";
  } catch {
    return true;
  }
}

function markSeen(ownerId: string) {
  try {
    window.localStorage.setItem(tourKey(ownerId), "1");
  } catch {
    // Nothing to do: tourSeen() already treats this browser as seen.
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function WelcomeTour({ ownerId, slug }: { ownerId: string; slug: string }) {
  const steps = tourSteps(slug);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const panel = useRef<HTMLDivElement | null>(null);
  const before = useRef<Element | null>(null);

  useEffect(() => {
    if (tourSeen(ownerId)) return;
    before.current = document.activeElement;
    setOpen(true);
  }, [ownerId]);

  // Point at this step's section, and take focus into the tour.
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const el = document.querySelector(steps[step].target);
    if (!el) return;
    el.setAttribute("data-tour-on", "");
    el.scrollIntoView?.({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    return () => el.removeAttribute("data-tour-on");
    // steps is rebuilt each render from slug; the step's target is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, slug]);

  const close = useCallback(() => {
    markSeen(ownerId);
    setOpen(false);
    const back = before.current;
    if (back instanceof HTMLElement) back.focus();
  }, [ownerId]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;
  const s = steps[step];
  const lastStep = step === steps.length - 1;

  return (
    <>
      <div className={styles.tourScrim} aria-hidden="true" onClick={close} />
      <div
        ref={panel}
        className={styles.tour}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className={styles.tourHead}>
          <Kicker>Welcome to your dashboard</Kicker>
          <span className={styles.tourCount}>
            {step + 1} of {steps.length}
          </span>
        </div>
        <ol className={styles.tourDots} aria-hidden="true">
          {steps.map((t, i) => (
            <li key={t.title} className={i === step ? `${styles.tourDot} ${styles.tourDotOn}` : styles.tourDot} />
          ))}
        </ol>
        <div key={step} className={styles.tourStep} aria-live="polite">
          <h2 id="tour-title" className={styles.h2}>
            {s.title}
          </h2>
          <p id="tour-body" className={styles.lead}>
            {s.body}
          </p>
        </div>
        <div className={styles.tourActions}>
          {step > 0 ? (
            <SMButton variant="outline" onClick={() => setStep(step - 1)}>
              Back
            </SMButton>
          ) : null}
          {lastStep ? (
            <SMButton variant="solid" onClick={close}>
              Done
            </SMButton>
          ) : (
            <SMButton variant="solid" iconAfter="arrow_forward" onClick={() => setStep(step + 1)}>
              Next
            </SMButton>
          )}
          {lastStep ? null : (
            <SMButton variant="ghost" onClick={close}>
              Skip tour
            </SMButton>
          )}
        </div>
      </div>
    </>
  );
}

export default WelcomeTour;
