import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import type { ApiEnv } from "../config/env";
import { logger } from "../lib/logger";
import { TranscriptSourceModel } from "../models";

export interface TempAudioStorage {
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
}

export class S3TempAudioStorage implements TempAudioStorage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: {
    bucket: string;
    region: string;
    endpoint?: string;
    accessKeyId: string;
    secretAccessKey: string;
  }) {
    this.bucket = options.bucket;
    this.client = new S3Client({
      region: options.region,
      ...(options.endpoint ? { endpoint: options.endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey
      }
    });
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType
      })
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key
      })
    );
    if (!response.Body) {
      throw new Error(`Empty response body for S3 key: ${key}`);
    }
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key
      })
    );
  }
}

export class LocalTempAudioStorage implements TempAudioStorage {
  private readonly rootDir: string;

  constructor(rootDir = join(tmpdir(), "learntube-temp-audio")) {
    this.rootDir = rootDir;
  }

  private resolveSafePath(key: string): string {
    const safeKey = normalize(key).replace(/^(\.\.(\/|\\|$))+/, "");
    return join(this.rootDir, safeKey);
  }

  async putObject(key: string, body: Buffer): Promise<void> {
    const fullPath = this.resolveSafePath(key);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, body);
  }

  async getObject(key: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(key);
    return readFile(fullPath);
  }

  async deleteObject(key: string): Promise<void> {
    const fullPath = this.resolveSafePath(key);
    await rm(fullPath, { force: true });
  }
}

export function createTempAudioStorage(env: ApiEnv): TempAudioStorage {
  if (env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
    return new S3TempAudioStorage({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    });
  }
  return new LocalTempAudioStorage();
}

/**
 * Deletes expired or abandoned temporary raw audio objects according to the
 * retention policy.
 */
export async function cleanupAbandonedAudioUploads(storage: TempAudioStorage): Promise<number> {
  const now = new Date();
  const expiredSources = await TranscriptSourceModel.find({
    kind: "upload_audio",
    tempStorageKey: { $exists: true, $ne: null },
    rawAudioDeletedAt: { $exists: false },
    retentionExpiresAt: { $lte: now }
  });

  let deletedCount = 0;
  for (const source of expiredSources) {
    if (!source.tempStorageKey) continue;
    try {
      await storage.deleteObject(source.tempStorageKey);
      source.rawAudioDeletedAt = new Date();
      await source.save();
      deletedCount += 1;
    } catch (err) {
      logger.warn("Failed to delete expired temporary audio object", {
        sourceId: String(source._id),
        key: source.tempStorageKey,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }

  return deletedCount;
}
