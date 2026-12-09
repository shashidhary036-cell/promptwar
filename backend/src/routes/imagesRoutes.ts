import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { analyzeItemImage } from '../services/aiImageAnalysisService.js';
import { runMatchingForFoundItem, runMatchingForLostItem } from '../services/matchingEngine.js';
import { MAX_UPLOAD_BYTES, readSecureImage, storeSecureImage } from '../services/storageService.js';

export const imagesRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

const metaSchema = z.object({
  entityType: z.enum(['LOST', 'FOUND']),
  entityId: z.string().uuid('Valid entity UUID required'),
  isReferenceStock: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

// POST /api/images/upload — Strict magic-byte check, EXIF strip, Gemini structured vision analysis & automatic re-matching
imagesRouter.post('/upload', optionalAuth, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided under field "image".' });
      return;
    }

    const meta = metaSchema.parse(req.body);
    const db = getDb();
    let reportedCategory = 'Other';
    let reportedDescription = '';

    if (meta.entityType === 'LOST') {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required to upload photos to a lost report.' });
        return;
      }
      const lostRes = await db.query<{ user_id: string; category: string; description: string }>(
        'SELECT user_id, category, description FROM lost_items WHERE id = $1',
        [meta.entityId]
      );
      if (!lostRes.rows[0]) {
        res.status(404).json({ error: 'Lost report not found.' });
        return;
      }
      if (lostRes.rows[0].user_id !== req.user.sub && req.user.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden: cannot attach images to another user’s lost report.' });
        return;
      }
      reportedCategory = lostRes.rows[0].category;
      reportedDescription = lostRes.rows[0].description;
    } else {
      const foundRes = await db.query<{ finder_user_id: string | null; category: string; description: string }>(
        'SELECT finder_user_id, category, description FROM found_items WHERE id = $1',
        [meta.entityId]
      );
      if (!foundRes.rows[0]) {
        res.status(404).json({ error: 'Found item not found.' });
        return;
      }
      if (
        foundRes.rows[0].finder_user_id &&
        req.user &&
        foundRes.rows[0].finder_user_id !== req.user.sub &&
        req.user.role === 'student'
      ) {
        res.status(403).json({ error: 'Forbidden: cannot attach images to another user’s found report.' });
        return;
      }
      reportedCategory = foundRes.rows[0].category;
      reportedDescription = foundRes.rows[0].description;
    }

    // 1. Validate magic bytes, strip EXIF GPS, store securely
    const stored = await storeSecureImage(req.file.buffer, true);

    // 2. Run structured Gemini Vision analysis on the EXIF-stripped buffer (GPS metadata never leaves server)
    const analysis = await analyzeItemImage({
      imageBuffer: stored.cleanBuffer,
      mimeType: stored.mimeType,
      reportedCategory,
      reportedDescription,
    });

    const id = crypto.randomUUID();
    const safeFilename = (req.file.originalname || 'upload.jpg').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

    await db.query(
      `INSERT INTO item_images
        (id, entity_type, lost_item_id, found_item_id, storage_provider, storage_bucket, object_key, original_filename, mime_type, size_bytes, exif_stripped, pii_redacted, is_reference_stock, is_private_vault, uploaded_by, ai_analysis_json, analysis_source, image_quality, contains_reported_object)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE,$12,TRUE,$13,$14::jsonb,$15,$16,$17)`,
      [
        id,
        meta.entityType,
        meta.entityType === 'LOST' ? meta.entityId : null,
        meta.entityType === 'FOUND' ? meta.entityId : null,
        stored.provider,
        stored.bucket,
        stored.objectKey,
        safeFilename,
        stored.mimeType,
        stored.sizeBytes,
        stored.exifStripped,
        meta.isReferenceStock,
        req.user?.sub ?? null,
        JSON.stringify(analysis),
        analysis.analysisSource,
        analysis.imageQuality,
        analysis.containsReportedObject,
      ]
    );

    // Update quality score & AI status on found_item if applicable, then re-run matching!
    if (meta.entityType === 'FOUND') {
      await db.query(
        `UPDATE found_items
         SET image_quality_score = $1,
             material = CASE WHEN material = 'Unspecified' AND $2 <> 'Unverified' AND $2 <> 'Unclear' THEN $2 ELSE material END,
             ai_status = $3,
             updated_at = NOW()
         WHERE id = $4`,
        [
          analysis.imageQualityScore,
          analysis.material,
          analysis.isFallback ? 'SQL_FALLBACK' : 'ENRICHED',
          meta.entityId,
        ]
      );
      await runMatchingForFoundItem(meta.entityId);
    } else {
      if (!analysis.isFallback && analysis.material !== 'Unverified' && analysis.material !== 'Unclear') {
        await db.query(
          `UPDATE lost_items SET material = CASE WHEN material = 'Unspecified' THEN $1 ELSE material END, updated_at = NOW() WHERE id = $2`,
          [analysis.material, meta.entityId]
        );
      }
      await runMatchingForLostItem(meta.entityId);
    }

    res.status(201).json({
      image: {
        id,
        entityType: meta.entityType,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        exifStripped: stored.exifStripped,
        piiRedacted: true,
        storageProvider: stored.provider,
        analysis,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/images/:id/analysis — Structured Vision Analysis (Owner or Staff/Admin only)
imagesRouter.get('/:id/analysis', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const imgRes = await db.query<{
      id: string;
      uploaded_by: string | null;
      ai_analysis_json: Record<string, unknown> | null;
      analysis_source: string;
    }>('SELECT id, uploaded_by, ai_analysis_json, analysis_source FROM item_images WHERE id = $1', [req.params.id]);

    const img = imgRes.rows[0];
    if (!img) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    if (!isPrivileged && img.uploaded_by !== req.user!.sub) {
      res.status(403).json({ error: 'Forbidden: structured image analysis is private to owner and authorized staff.' });
      return;
    }

    res.json({ id: img.id, analysisSource: img.analysis_source, analysis: img.ai_analysis_json });
  } catch (err) {
    next(err);
  }
});

// GET /api/images/:id — Authenticated protected image download
imagesRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const imgRes = await db.query<{
      id: string;
      storage_provider: 'GCS' | 'LOCAL';
      storage_bucket: string;
      object_key: string;
      mime_type: string;
      uploaded_by: string | null;
    }>('SELECT * FROM item_images WHERE id = $1', [req.params.id]);

    const img = imgRes.rows[0];
    if (!img) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'staff';
    if (!isPrivileged && img.uploaded_by !== req.user!.sub) {
      res.status(403).json({ error: 'Forbidden: private item images are restricted to the owner and authorized staff.' });
      return;
    }

    const data = await readSecureImage(img.storage_provider, img.storage_bucket, img.object_key);
    res.setHeader('Content-Type', img.mime_type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(data);
  } catch (err) {
    next(err);
  }
});
