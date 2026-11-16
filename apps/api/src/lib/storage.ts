import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { storageBlobs } from "../db/schema";
import type { Bindings } from "../types/env";

/**
 * Vendor-agnostic storage interface for work order photos.
 * Implementations:
 * - `R2StorageProvider`: Cloudflare R2 (production).
 * - `D1BlobStorageProvider`: base64 blobs in D1 (local/dev fallback).
 * Add new providers here without touching business logic.
 */
export interface StorageProvider {
  put(key: string, data: ArrayBuffer, mimeType: string): Promise<void>;
  get(key: string): Promise<{ data: ArrayBuffer; mimeType: string } | null>;
  delete(key: string): Promise<void>;
}

export class R2StorageProvider implements StorageProvider {
  constructor(private bucket: R2Bucket) {}

  async put(key: string, data: ArrayBuffer, mimeType: string): Promise<void> {
    await this.bucket.put(key, data, {
      httpMetadata: { contentType: mimeType },
    });
  }

  async get(key: string) {
    const obj = await this.bucket.get(key);
    if (!obj) return null;
    return {
      data: await obj.arrayBuffer(),
      mimeType: obj.httpMetadata?.contentType ?? "application/octet-stream",
    };
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}

export class D1BlobStorageProvider implements StorageProvider {
  constructor(private db: DrizzleD1Database) {}

  async put(key: string, data: ArrayBuffer, mimeType: string): Promise<void> {
    const base64 = arrayBufferToBase64(data);
    await this.db
      .insert(storageBlobs)
      .values({ key, mimeType, data: base64, sizeBytes: data.byteLength })
      .onConflictDoUpdate({
        target: storageBlobs.key,
        set: { mimeType, data: base64, sizeBytes: data.byteLength },
      });
  }

  async get(key: string) {
    const [row] = await this.db
      .select()
      .from(storageBlobs)
      .where(eq(storageBlobs.key, key))
      .limit(1);
    if (!row) return null;
    return {
      data: base64ToArrayBuffer(row.data),
      mimeType: row.mimeType,
    };
  }

  async delete(key: string): Promise<void> {
    await this.db.delete(storageBlobs).where(eq(storageBlobs.key, key));
  }
}

export function getStorageProvider(env: Bindings): StorageProvider {
  if (env.PHOTOS_BUCKET) return new R2StorageProvider(env.PHOTOS_BUCKET);
  return new D1BlobStorageProvider(drizzle(env.DB));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Generate a collision-safe storage key for a work order photo. */
export function buildPhotoKey(
  workOrderId: number,
  type: "BEFORE" | "AFTER",
  mimeType: string
): string {
  const ext = mimeType === "image/png" ? "png" : "jpg";
  const unique = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  return `work-orders/${workOrderId}/${type.toLowerCase()}-${unique}.${ext}`;
}
