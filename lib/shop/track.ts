// Loads one order for its track page (/<store>/track/<reference>), always
// inside one store. Server only.
//
// Who sees it (OWASP ASVS L2, no IDOR by reference):
// - Only a paid order (paid, or sent: "fulfilled") has a track page; any
//   other reference reads as not found.
// - An order a signed-in shopper placed (StoreOrder.shopperId, set from the
//   session at checkout, never from a form) shows only to that shopper,
//   signed in to this store. Signed out, they are asked to sign in first;
//   another shopper gets not found, the same as a reference that doesn't exist.
// - An order placed without an account keeps the order page's rule: its
//   reference (KG- and 10 random characters) is what opens it.
import { prisma } from "@/lib/db";
import { isReference } from "./reference";
import { decodeParam } from "./store";
import type { TrackOrder } from "./track-view";

export type TrackLoad = { kind: "ok"; order: TrackOrder } | { kind: "signin"; reference: string } | { kind: "none" };

export async function loadTrack(storeId: string, rawRef: string, shopperId: string | null): Promise<TrackLoad> {
  const reference = decodeParam(rawRef);
  if (!reference || !isReference(reference)) return { kind: "none" };
  const row = await prisma.storeOrder.findFirst({
    where: { reference, storeId, status: { in: ["paid", "fulfilled"] }, paidAt: { not: null } },
    select: {
      reference: true,
      createdAt: true,
      paidAt: true,
      collect: true,
      sentAt: true,
      courier: true,
      trackingNumber: true,
      deliveredAt: true,
      readyAt: true,
      collectedAt: true,
      name: true,
      address: true,
      shopperId: true,
      lines: { select: { name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" } },
    },
  });
  if (!row) return { kind: "none" };
  const { shopperId: owner, readyAt, collectedAt, ...rest } = row;
  // A collect order's steps (step 11): marked ready and collected by the
  // owner (OC-ready, OC-collected) stand where a delivery's sent and delivered do.
  const order = rest.collect ? { ...rest, sentAt: readyAt, deliveredAt: collectedAt } : rest;
  if (owner) {
    if (!shopperId) return { kind: "signin", reference };
    if (owner !== shopperId) return { kind: "none" };
  }
  return { kind: "ok", order };
}
