import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Storage } from '@google-cloud/storage';

const ALLOWED_SIGNATURES: { mime: string; ext: string; check: (buf: Buffer) => boolean }[] = [
  {
    mime: 'image/jpeg',
    ext: '.jpg',
    check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: 'image/png',
    ext: '.png',
    check: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    ext: '.webp',
    check: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
];

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/** Validates uploaded image strictly via binary magic bytes (never trusting filename/Content-Type). */
export function validateImageBuffer(buf: Buffer): { mime: string; ext: string } {
  if (!buf || buf.length === 0) {
    throw new Error('Empty image upload.');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds maximum allowed size of 5 MB.');
  }
  const matched = ALLOWED_SIGNATURES.find((sig) => sig.check(buf));
  if (!matched) {
    throw new Error('Unsupported or spoofed image format. Only JPEG, PNG, and WebP images are permitted.');
  }
  return { mime: matched.mime, ext: matched.ext };
}

/**
 * Strips JPEG APP1 (EXIF/GPS/XMP) and COM segments directly from binary buffer
 * so GPS coordinates & camera metadata never persist to disk or cloud storage.
 */
export function stripExifMetadata(buf: Buffer, mime: string): Buffer {
  if (mime !== 'image/jpeg') return buf;
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;

  const chunks: Buffer[] = [buf.subarray(0, 2)];
  let offset = 2;

  while (offset < buf.length - 1) {
    if (buf[offset] !== 0xff) {
      chunks.push(buf.subarray(offset));
      break;
    }
    const marker = buf[offset + 1];
    // SOS (Start of Scan) — remainder is compressed image payload
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(buf.subarray(offset));
      break;
    }
    if (offset + 4 > buf.length) break;
    const segLen = buf.readUInt16BE(offset + 2);
    const nextOffset = offset + 2 + segLen;
    // Strip APP1..APP15 (0xE1..0xEF) & COM (0xFE) which hold EXIF, GPS, IPTC, XMP
    const isMetadataSegment = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadataSegment) {
      chunks.push(buf.subarray(offset, Math.min(nextOffset, buf.length)));
    }
    offset = nextOffset;
  }

  return Buffer.concat(chunks);
}

export interface StoredImageResult {
  provider: 'GCS' | 'LOCAL';
  bucket: string;
  objectKey: string;
  mimeType: string;
  sizeBytes: number;
  exifStripped: boolean;
  /** EXIF-stripped bytes for internal downstream Vision analysis (never serialized in API JSON) */
  cleanBuffer: Buffer;
}

function getUploadsRoot(): string {
  if (process.env.UPLOAD_DIR?.trim()) {
    return path.resolve(process.env.UPLOAD_DIR.trim());
  }
  if (process.env.VERCEL) {
    return '/tmp/reclaimai-uploads';
  }
  return path.resolve(process.cwd(), 'uploads');
}

export class StorageUnavailableError extends Error {
  statusCode = 503;
  constructor(message = 'Image storage service is temporarily unavailable. Your text report can still be submitted without photos.') {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

export async function storeSecureImage(
  rawBuffer: Buffer,
  isPrivateVault: boolean
): Promise<StoredImageResult> {
  const { mime, ext } = validateImageBuffer(rawBuffer);
  if (process.env.SIMULATE_STORAGE_OUTAGE === 'true') {
    throw new StorageUnavailableError();
  }
  const cleanBuffer = stripExifMetadata(rawBuffer, mime);
  const objectKey = `${isPrivateVault ? 'vault' : 'clean'}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}${ext}`;

  const gcsBucketName = process.env.GCS_BUCKET_NAME?.trim();
  if (gcsBucketName) {
    try {
      const storage = new Storage({ projectId: process.env.GCP_PROJECT_ID || undefined });
      const file = storage.bucket(gcsBucketName).file(objectKey);
      await file.save(cleanBuffer, {
        contentType: mime,
        resumable: false,
        metadata: {
          cacheControl: 'private, max-age=0, no-store',
          metadata: { exifStripped: 'true', privateVault: String(isPrivateVault) },
        },
      });
      return {
        provider: 'GCS',
        bucket: gcsBucketName,
        objectKey,
        mimeType: mime,
        sizeBytes: cleanBuffer.length,
        exifStripped: true,
        cleanBuffer,
      };
    } catch {
      throw new StorageUnavailableError();
    }
  }

  // Secure local disk storage fallback (never served statically without auth!)
  try {
    const uploadsRoot = getUploadsRoot();
    const fullPath = path.join(uploadsRoot, objectKey);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, cleanBuffer);
  } catch {
    throw new StorageUnavailableError();
  }

  return {
    provider: 'LOCAL',
    bucket: isPrivateVault ? 'local-private-vault' : 'local-clean-media',
    objectKey,
    mimeType: mime,
    sizeBytes: cleanBuffer.length,
    exifStripped: true,
    cleanBuffer,
  };
}

export async function readSecureImage(provider: 'GCS' | 'LOCAL', bucket: string, objectKey: string): Promise<Buffer> {
  if (provider === 'GCS') {
    const storage = new Storage({ projectId: process.env.GCP_PROJECT_ID || undefined });
    const [contents] = await storage.bucket(bucket).file(objectKey).download();
    return contents;
  }
  // Prevent path traversal
  const uploadsRoot = getUploadsRoot();
  const target = path.resolve(uploadsRoot, objectKey);
  if (!target.startsWith(uploadsRoot)) {
    throw new Error('Invalid object key path');
  }
  return fs.readFileSync(target);
}
