import fs from "fs/promises";
import path from "path";
import { getEnv } from "@/lib/env";

export interface StorageProvider {
  putObject(key: string, data: Buffer, contentType: string): Promise<string>;
  getObject(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  deleteObject(key: string): Promise<void>;
}

function sanitizeKey(key: string): string {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized.includes("..") || normalized.includes("\0")) {
    throw new Error("Invalid storage key");
  }
  return normalized;
}

function inferContentType(key: string): string {
  if (key.endsWith(".webp")) return "image/webp";
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".jpg") || key.endsWith(".jpeg")) return "image/jpeg";
  if (key.endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

class LocalStorageProvider implements StorageProvider {
  private baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(process.cwd(), baseDir);
  }

  private resolveSafePath(key: string): string {
    const clean = sanitizeKey(key);
    const full = path.resolve(this.baseDir, clean);
    if (!full.startsWith(this.baseDir + path.sep) && full !== this.baseDir) {
      throw new Error("Path traversal blocked");
    }
    return full;
  }

  async putObject(key: string, data: Buffer): Promise<string> {
    const clean = sanitizeKey(key);
    const dest = this.resolveSafePath(clean);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, data);
    return clean;
  }

  async getObject(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    const clean = sanitizeKey(key);
    const target = this.resolveSafePath(clean);
    try {
      const data = await fs.readFile(target);
      return { data, contentType: inferContentType(clean) };
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.rm(target, { force: true });
  }
}

class S3StorageProvider implements StorageProvider {
  async putObject(key: string, data: Buffer, contentType: string): Promise<string> {
    const env = getEnv();
    const clean = sanitizeKey(key);
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
    });
    await client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: clean,
        Body: data,
        ContentType: contentType,
      }),
    );
    return clean;
  }

  async getObject(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    const env = getEnv();
    const clean = sanitizeKey(key);
    try {
      const { S3Client, GetObjectCommand } = await import("@aws-sdk/client-s3");
      const client = new S3Client({
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT || undefined,
        credentials:
          env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
            ? {
                accessKeyId: env.S3_ACCESS_KEY_ID,
                secretAccessKey: env.S3_SECRET_ACCESS_KEY,
              }
            : undefined,
        forcePathStyle: Boolean(env.S3_ENDPOINT),
      });
      const resp = await client.send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: clean }),
      );
      if (!resp.Body) return null;
      const bytes = await resp.Body.transformToByteArray();
      return {
        data: Buffer.from(bytes),
        contentType: resp.ContentType || inferContentType(clean),
      };
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const env = getEnv();
    const clean = sanitizeKey(key);
    const { S3Client, DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    const client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
    });
    await client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: clean }));
  }
}

export function getStorageProvider(): StorageProvider {
  const env = getEnv();
  if (env.STORAGE_PROVIDER === "s3" && env.S3_BUCKET) {
    return new S3StorageProvider();
  }
  return new LocalStorageProvider(env.LOCAL_STORAGE_DIR);
}
