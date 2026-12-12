// Encrypts small secrets we must keep but never show again (a store's PayFast
// passphrase). AES-256-GCM with a key derived from AUTH_SECRET.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { authSecret } from "./secret";

const PREFIX = "v1";
// GCM tags are always the full 16 bytes: a shorter tag would make forgeries easier.
const TAG_BYTES = 16;

function key(): Buffer {
  return createHash("sha256").update(`kgosi:stored-secret:${PREFIX}:${authSecret()}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG_BYTES });
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64url"), tag.toString("base64url"), body.toString("base64url")].join(":");
}

/** Returns null when the value is missing, tampered with or was sealed with another secret. */
export function decryptSecret(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const parts = sealed.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  try {
    const tag = Buffer.from(parts[2], "base64url");
    if (tag.length !== TAG_BYTES) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(parts[1], "base64url"), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
