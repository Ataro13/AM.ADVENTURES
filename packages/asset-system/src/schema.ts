import { z } from 'zod';
import { ID_PATTERN } from '@am-adventure/core';

const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(ID_PATTERN, 'id must contain only letters, digits, "_" and "-"');

/**
 * Asset registry schemas (Block 2, ADR-002).
 *
 * An `AssetDefinition` is the registry row for one payload. In format v4
 * the payload still lives as an embedded data URL (in the registry row
 * and, during the transition, in the slots that use it); `dataUrl: null`
 * marks a missing asset that the Asset Browser can relink later. The
 * `hash` field is a non-cryptographic FNV-1a 64 content hash used for
 * deduplication and display only.
 */

export const AssetKindSchema = z.enum(['image', 'audio', 'font', 'video', 'data']);
export type AssetKind = z.infer<typeof AssetKindSchema>;

export const ASSET_KINDS: readonly AssetKind[] = ['image', 'audio', 'font', 'video', 'data'];

export const AssetDefinitionSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(255),
  kind: AssetKindSchema,
  /** MIME type parsed from the data URL (or declared for missing assets). */
  mimeType: z.string().trim().min(1).max(120).default('application/octet-stream'),
  /** Embedded `data:<mime>;base64,…` payload; null = missing/relink needed. */
  dataUrl: z
    .string()
    .startsWith('data:')
    .max(20_000_000, 'embedded asset is too large for a single project file')
    .nullable()
    .default(null),
  /** FNV-1a 64 hex (16 chars) over the data URL payload; '' for missing. */
  hash: z
    .string()
    .max(64)
    .regex(/^[0-9a-f]*$/, 'hash must be lowercase hex')
    .default(''),
  /** Decoded payload size in bytes (0 for missing assets). */
  sizeBytes: z.number().int().min(0).max(20_000_000).default(0),
  width: z.number().int().positive().max(20_000).optional(),
  height: z.number().int().positive().max(20_000).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(16).default([]),
});
export type AssetDefinition = z.infer<typeof AssetDefinitionSchema>;
