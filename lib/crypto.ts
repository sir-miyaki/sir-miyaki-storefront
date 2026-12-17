// Encrypts small secrets we must keep but never show again (a store's PayFast
// passphrase). AES-256-GCM.
//
// Two key versions:
// - v2: key derived from DATA_ENCRYPTION_KEY, a secret used for nothing else.
//   New values use it whenever it is set.
// - v1: key derived from AUTH_SECRET (which also signs sessions). Values sealed
//   before DATA_ENCRYPTION_KEY existed still open with it, and are sealed again
//   with v2 when the server next starts (lib/reseal.ts, run from
//   instrumentation.ts) or when an owner saves their PayFast settings.
// So a leaked or rotated session secret no longer exposes or breaks the
// passphrases once they are all v2.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { authSecret, dataEncryptionKey } from "./secret";

// GCM tags are always the full 16 bytes: a shorter tag would make forgeries easier.
const TAG_BYTES = 16;

type Version = "v1" | "v2";

function key(version: Version): Buffer | null {
  const secret = version === "v2" ? dataEncryptionKey() : authSecret();
  if (!secret) return null;
  return createHash("sha256").update(`kgosi:stored-secret:${version}:${secret}`).digest();
}

/** The version new values are sealed with. */
export function currentSealVersion(): Version {
  return dataEncryptionKey() ? "v2" : "v1";
}

export function encryptSecret(plain: string): string {
  const version = currentSealVersion();
  const k = key(version) as Buffer;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv, { authTagLength: TAG_BYTES });
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [version, iv.toString("base64url"), tag.toString("base64url"), body.toString("base64url")].join(":");
}

/** Returns null when the value is missing, tampered with, or its key isn't set.
 *  Throws when a key is set up wrongly in production (see lib/secret.ts), so a
 *  payment notice fails loudly and PayFast retries. */
export function decryptSecret(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const parts = sealed.split(":");
  if (parts.length !== 4 || (parts[0] !== "v1" && parts[0] !== "v2")) return null;
  const k = key(parts[0]);
  if (!k) return null;
  try {
    const tag = Buffer.from(parts[2], "base64url");
    if (tag.length !== TAG_BYTES) return null;
    const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(parts[1], "base64url"), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

