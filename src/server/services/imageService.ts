import crypto from "crypto";
import sharp from "sharp";
import { AppError } from "@/server/policies/errors";
import { getStorageProvider } from "@/server/providers/storage";
import type { IItemImage } from "@/server/models";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_MIME_TYPES = ALLOWED_IMAGE_MIME_TYPES;

export function detectImageMagicBytes(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Computes a 64-bit difference hash (dHash) encoded as a 16-char hex string.
 */
export async function computePerceptualHash(buf: Buffer): Promise<string> {
  const { data } = await sharp(buf)
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * 9 + x] ?? 0;
      const right = data[y * 9 + x + 1] ?? 0;
      bits += left > right ? "1" : "0";
    }
  }
  let hex = "";
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const xor = parseInt(hashA[i]!, 16) ^ parseInt(hashB[i]!, 16);
    dist += xor.toString(2).replace(/0/g, "").length;
  }
  return dist;
}

export async function processAndStoreItemImage(
  buffer: Buffer,
  declaredMime?: string,
): Promise<IItemImage> {
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError("INVALID_IMAGE_SIZE", "Image must be between 1 byte and 5 MB", 400);
  }

  if (declaredMime && !ALLOWED_MIME_TYPES.has(declaredMime)) {
    throw new AppError("UNSUPPORTED_IMAGE_TYPE", "Only JPEG, PNG, and WebP images are allowed", 400);
  }

  const detectedMime = detectImageMagicBytes(buffer);
  if (!detectedMime) {
    throw new AppError(
      "INVALID_IMAGE_MAGIC",
      "File content does not match a valid JPEG, PNG, or WebP signature",
      400,
    );
  }

  const id = crypto.randomUUID();
  const storage = getStorageProvider();

  // Calling .rotate() without .withMetadata() strips EXIF/GPS/XMP tags
  const origPipeline = sharp(buffer)
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 });

  const { data: origBuf, info } = await origPipeline.toBuffer({ resolveWithObject: true });

  const thumbBuf = await sharp(origBuf)
    .resize(400, 400, { fit: "cover" })
    .webp({ quality: 78 })
    .toBuffer();

  const blurredBuf = await sharp(origBuf)
    .resize(480, 360, { fit: "cover" })
    .blur(8)
    .webp({ quality: 75 })
    .toBuffer();

  const pHash = await computePerceptualHash(origBuf);

  const originalKey = await storage.putObject(`orig/${id}.webp`, origBuf, "image/webp");
  const thumbKey = await storage.putObject(`thumb/${id}.webp`, thumbBuf, "image/webp");
  const blurredKey = await storage.putObject(`blurred/${id}.webp`, blurredBuf, "image/webp");

  return {
    originalKey,
    thumbKey,
    blurredKey,
    pHash,
    mimeType: "image/webp",
    sizeBytes: origBuf.length,
    width: info.width,
    height: info.height,
  };
}

export async function validateAndEncodeSignaturePng(dataUrl: string): Promise<Buffer> {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match?.[1]) {
    throw new AppError("INVALID_SIGNATURE", "Signature must be a valid PNG data URL", 400);
  }
  const raw = Buffer.from(match[1], "base64");
  if (raw.length > 512 * 1024) {
    throw new AppError("SIGNATURE_TOO_LARGE", "Signature image exceeds 512 KB", 400);
  }
  const detected = detectImageMagicBytes(raw);
  if (detected !== "image/png") {
    throw new AppError("INVALID_SIGNATURE", "Signature payload is not a valid PNG", 400);
  }
  return sharp(raw)
    .resize(600, 240, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .png()
    .toBuffer();
}

export async function processAndStoreSignatureImage(dataUrl: string): Promise<string> {
  const cleanPng = await validateAndEncodeSignaturePng(dataUrl);
  const key = `signatures/${crypto.randomUUID()}.png`;
  await getStorageProvider().putObject(key, cleanPng, "image/png");
  return key;
}
