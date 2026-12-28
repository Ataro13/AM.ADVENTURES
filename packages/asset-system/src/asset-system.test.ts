import { describe, expect, it } from 'vitest';
import {
  contentHash,
  createAsset,
  findMissingAssets,
  formatByteSize,
  kindFromMimeType,
  parseDataUrl,
  registerAsset,
  registerAssets,
} from './defaults.js';
import { AssetDefinitionSchema } from './schema.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const PNG_COPY = 'data:image/png;base64,iVBORw0KGgo=';
const JPG = 'data:image/jpeg;base64,/9j/4AAQ';

describe('contentHash', () => {
  it('is stable, 16 lowercase hex chars, and payload-sensitive', () => {
    expect(contentHash(PNG)).toMatch(/^[0-9a-f]{16}$/);
    expect(contentHash(PNG)).toBe(contentHash(PNG));
    expect(contentHash(PNG)).not.toBe(contentHash(JPG));
    expect(contentHash('')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('parseDataUrl / kindFromMimeType', () => {
  it('parses mime, approximate decoded size and kind', () => {
    const info = parseDataUrl(PNG);
    expect(info.mimeType).toBe('image/png');
    expect(info.kind).toBe('image');
    expect(info.sizeBytes).toBeGreaterThan(0);
    expect(info.hash).toBe(contentHash(PNG));
  });

  it('classifies audio/font/video/data mime types', () => {
    expect(kindFromMimeType('audio/mpeg')).toBe('audio');
    expect(kindFromMimeType('font/woff2')).toBe('font');
    expect(kindFromMimeType('application/font-woff')).toBe('font');
    expect(kindFromMimeType('video/mp4')).toBe('video');
    expect(kindFromMimeType('application/octet-stream')).toBe('data');
  });
});

describe('createAsset / registerAsset', () => {
  it('creates a valid registry row with hash and size', () => {
    const asset = createAsset({ name: 'hero.png', dataUrl: PNG, width: 32, height: 48 });
    expect(AssetDefinitionSchema.safeParse(asset).success).toBe(true);
    expect(asset.kind).toBe('image');
    expect(asset.hash).toBe(contentHash(PNG));
    expect(asset.id).toMatch(/^asset_/);
  });

  it('deduplicates identical payloads (hash + size)', () => {
    const first = registerAsset([], { name: 'a.png', dataUrl: PNG });
    const second = registerAsset(first.assets, { name: 'b.png', dataUrl: PNG_COPY });
    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.assets).toHaveLength(1);
    expect(second.asset.id).toBe(first.asset.id);
    expect(second.asset.name).toBe('a.png');
  });

  it('registerAssets adds only new payloads', () => {
    const { assets, added } = registerAssets(
      [],
      [
        { name: 'a.png', dataUrl: PNG },
        { name: 'copy.png', dataUrl: PNG_COPY },
        { name: 'b.jpg', dataUrl: JPG },
      ],
    );
    expect(assets).toHaveLength(2);
    expect(added).toHaveLength(2);
  });
});

describe('findMissingAssets / formatByteSize', () => {
  it('finds rows without a payload', () => {
    const present = createAsset({ name: 'a.png', dataUrl: PNG });
    const missing = { ...present, id: 'asset_missing', dataUrl: null, hash: '', sizeBytes: 0 };
    expect(findMissingAssets([present, missing]).map((a) => a.id)).toEqual(['asset_missing']);
  });

  it('formats byte sizes', () => {
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});
