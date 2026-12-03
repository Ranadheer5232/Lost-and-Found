import crypto from "crypto";
import { getEnv } from "@/lib/env";

export interface EncryptedPayload {
  keyVersion: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

function parseKeyMap(): Map<string, Buffer> {
  const raw = getEnv().FIELD_ENCRYPTION_KEYS;
  const map = new Map<string, Buffer>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const version = trimmed.slice(0, eq).trim();
    const secret = trimmed.slice(eq + 1).trim();
    const buf =
      /^[0-9a-fA-F]{64}$/.test(secret)
        ? Buffer.from(secret, "hex")
        : Buffer.from(secret, "base64");
    if (buf.length !== 32) {
      throw new Error(`Encryption key for version '${version}' must be 32 bytes`);
    }
    map.set(version, buf);
  }
  if (map.size === 0) {
    throw new Error("FIELD_ENCRYPTION_KEYS has no valid keys configured");
  }
  return map;
}

export function getActiveKeyVersion(): string {
  return getEnv().FIELD_ENCRYPTION_ACTIVE_VERSION;
}

export function encryptString(plaintext: string, versionOverride?: string): EncryptedPayload {
  const keys = parseKeyMap();
  const keyVersion = versionOverride || getActiveKeyVersion();
  const key = keys.get(keyVersion);
  if (!key) {
    throw new Error(`Encryption key version '${keyVersion}' not found`);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    keyVersion,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

export function decryptString(payload: EncryptedPayload): string {
  const keys = parseKeyMap();
  const key = keys.get(payload.keyVersion);
  if (!key) {
    throw new Error(`Decryption key version '${payload.keyVersion}' not found`);
  }
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const ciphertext = Buffer.from(payload.ciphertext, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export function encryptJson<T>(data: T, versionOverride?: string): EncryptedPayload {
  return encryptString(JSON.stringify(data), versionOverride);
}

export function decryptJson<T>(payload: EncryptedPayload): T {
  return JSON.parse(decryptString(payload)) as T;
}

export function normalizeAnswerText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hashNormalizedAnswer(raw: string): string {
  const norm = normalizeAnswerText(raw);
  return crypto.createHash("sha256").update(norm, "utf8").digest("hex");
}
