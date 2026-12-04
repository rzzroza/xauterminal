import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { ENV } from "../_core/env";

const VERSION = "v1";

export class SecretBoxError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "SecretBoxError";
  }
}

function encryptionKey(): Buffer {
  const raw = ENV.exchangeEncryptionKey;
  if (!raw) {
    throw new SecretBoxError(
      "EXCHANGE_ENCRYPTION_KEY belum dikonfigurasi pada server.",
      "KEY_NOT_CONFIGURED"
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new SecretBoxError(
      "EXCHANGE_ENCRYPTION_KEY harus berupa base64 32 byte.",
      "KEY_INVALID"
    );
  }
  return key;
}

/** Encrypt a secret with AES-256-GCM; the user id is bound as associated data. */
export function sealSecret(plain: string, associatedData: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function openSecret(sealed: string, associatedData: string): string {
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new SecretBoxError(
      "Format secret tersimpan tidak valid.",
      "SECRET_INVALID"
    );
  }
  const [, ivPart, tagPart, dataPart] = parts;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivPart, "base64url")
    );
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final(),
    ]);
    return plain.toString("utf8");
  } catch {
    throw new SecretBoxError(
      "Secret exchange tidak dapat dibuka (key salah atau data berubah).",
      "SECRET_UNREADABLE"
    );
  }
}

export function keyFingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}
