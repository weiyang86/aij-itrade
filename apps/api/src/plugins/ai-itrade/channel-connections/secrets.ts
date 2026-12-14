import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";

export type EncryptedSecrets = { cipher: string; iv: string; tag: string };

const ALGORITHM = "aes-256-gcm";
const AAD_PREFIX = "ai-itrade-channel-connection:";

function unavailable(): never { throw new ServiceUnavailableException("Channel connection secrets unavailable"); }

/** Resolve a 32-byte key. Accepts 64 lowercase hex chars, or derives from a longer provisioned secret. */
export function resolveChannelSecretsKey(raw: string | undefined | null): Buffer {
  if (typeof raw !== "string" || raw.length < 32) unavailable();
  if (/^[a-f0-9]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return createHash("sha256").update(raw).digest();
}

export function encryptSecrets(plaintext: string, key: Buffer, aad: string): EncryptedSecrets {
  if (!plaintext || plaintext.length > 16384) unavailable();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(AAD_PREFIX + aad));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { cipher: encrypted.toString("hex"), iv: iv.toString("hex"), tag: tag.toString("hex") };
}

export function decryptSecrets(payload: EncryptedSecrets, key: Buffer, aad: string): string {
  if (!/^(?:[a-f0-9]{2})+$/.test(payload.cipher) || !/^[a-f0-9]{24}$/.test(payload.iv) || !/^[a-f0-9]{32}$/.test(payload.tag)) unavailable();
  try {
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(payload.iv, "hex"));
    decipher.setAAD(Buffer.from(AAD_PREFIX + aad));
    decipher.setAuthTag(Buffer.from(payload.tag, "hex"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(payload.cipher, "hex")), decipher.final()]);
    try { return plaintext.toString("utf8"); }
    finally { plaintext.fill(0); }
  } catch { unavailable(); }
}

/** Constant-time emptiness check helper for tests / audits — never logs content. */
export function secretsPayloadEqual(a: EncryptedSecrets | null, b: EncryptedSecrets | null): boolean {
  if (a === null || b === null) return a === b;
  try {
    const left = Buffer.from(a.cipher + a.iv + a.tag, "utf8");
    const right = Buffer.from(b.cipher + b.iv + b.tag, "utf8");
    return left.length === right.length && timingSafeEqual(left, right);
  } catch { return false; }
}
