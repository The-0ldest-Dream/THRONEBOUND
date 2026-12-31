import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { ASSET_CATEGORIES, ASSET_LIMITS, sanitizeAsset, sniffImage, type Asset, type AssetCategory, type AssetPatch, type ImageInfo } from '../core/assets';
import type { Result } from '../core/types';

const COLUMNS = 'id, name, category, mime, width, height, bytes, scale, offset_x, offset_y, sheet, created_at, updated_at';

interface Row {
  id: string; name: string; category: AssetCategory; mime: string; width: number; height: number; bytes: number;
  scale: number; offset_x: number; offset_y: number; sheet: string | null; created_at: number; updated_at: number;
}
const toAsset = (r: Row): Asset => ({
  id: r.id, name: r.name, category: r.category, mime: r.mime, width: r.width, height: r.height, bytes: r.bytes, scale: r.scale,
  offsetX: r.offset_x, offsetY: r.offset_y, sheet: r.sheet ? (JSON.parse(r.sheet) as Asset['sheet']) : null, createdAt: r.created_at, updatedAt: r.updated_at,
});
const fail = (message: string): { ok: false; errors: Record<string, string> } => ({ ok: false, errors: { file: message } });

/** Imported images, kept inside the database so backups and exports carry them. Listing never reads image data. */
export class AssetStore {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = Date.now) {}

  list(): Asset[] {
    return (this.db.prepare(`SELECT ${COLUMNS} FROM assets ORDER BY name COLLATE NOCASE, created_at`).all() as unknown as Row[]).map(toAsset);
  }

  get(id: string): Asset | undefined {
    const r = this.db.prepare(`SELECT ${COLUMNS} FROM assets WHERE id = ?`).get(id) as unknown as Row | undefined;
    return r && toAsset(r);
  }

  dataUrl(id: string): string | null {
    const r = this.db.prepare('SELECT mime, data FROM assets WHERE id = ?').get(id) as { mime: string; data: Uint8Array } | undefined;
    return r ? `data:${r.mime};base64,${Buffer.from(r.data).toString('base64')}` : null;
  }

  private check(data: Uint8Array, replacing = 0): ImageInfo | string {
    if (!(data instanceof Uint8Array) || data.length === 0) return 'The file is empty.';
    if (data.length > ASSET_LIMITS.fileBytes) return 'Images can be at most 5 MB.';
    const info = sniffImage(data);
    if (!info) return 'That is not a PNG, JPG, WebP or GIF image.';
    if (info.width > ASSET_LIMITS.pixels || info.height > ASSET_LIMITS.pixels) return `Images can be at most ${ASSET_LIMITS.pixels} pixels on a side.`;
    const used = Number((this.db.prepare('SELECT COALESCE(SUM(bytes), 0) n FROM assets').get() as { n: number }).n);
    if (used - replacing + data.length > ASSET_LIMITS.libraryBytes) return 'The library is full (60 MB). Delete something first.';
    return info;
  }

  private insert(a: Asset, data: Uint8Array): Asset {
    this.db.prepare(`INSERT INTO assets (${COLUMNS}, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      a.id, a.name, a.category, a.mime, a.width, a.height, a.bytes, a.scale, a.offsetX, a.offsetY, a.sheet ? JSON.stringify(a.sheet) : null, a.createdAt, a.updatedAt, data,
    );
    return a;
  }

  add(name: string, category: AssetCategory, data: Uint8Array): Result<Asset> {
    const info = this.check(data);
    if (typeof info === 'string') return fail(info);
    const now = this.now();
    const clean = String(name ?? '').trim().slice(0, ASSET_LIMITS.name) || 'Untitled';
    return {
      ok: true,
      value: this.insert({ id: crypto.randomUUID(), name: clean, category: ASSET_CATEGORIES.includes(category) ? category : 'character', ...info, bytes: data.length, scale: 1, offsetX: 0, offsetY: 0, sheet: null, createdAt: now, updatedAt: now }, data),
    };
  }

  update(id: string, patch: AssetPatch): Result<Asset> {
    const current = this.get(id);
    if (!current) return fail('That asset no longer exists.');
    const a = { ...sanitizeAsset(current, patch), updatedAt: this.now() };
    this.db.prepare('UPDATE assets SET name=?, category=?, scale=?, offset_x=?, offset_y=?, sheet=?, updated_at=? WHERE id=?')
      .run(a.name, a.category, a.scale, a.offsetX, a.offsetY, a.sheet ? JSON.stringify(a.sheet) : null, a.updatedAt, id);
    return { ok: true, value: a };
  }

  /** New picture, same name, settings and assignments. */
  replace(id: string, data: Uint8Array): Result<Asset> {
    const current = this.get(id);
    if (!current) return fail('That asset no longer exists.');
    const info = this.check(data, current.bytes);
    if (typeof info === 'string') return fail(info);
    this.db.prepare('UPDATE assets SET mime=?, width=?, height=?, bytes=?, data=?, updated_at=? WHERE id=?').run(info.mime, info.width, info.height, data.length, data, this.now(), id);
    return { ok: true, value: this.get(id)! };
  }

  duplicate(id: string): Result<Asset> {
    const current = this.get(id);
    const row = this.db.prepare('SELECT data FROM assets WHERE id = ?').get(id) as { data: Uint8Array } | undefined;
    if (!current || !row) return fail('That asset no longer exists.');
    const info = this.check(row.data);
    if (typeof info === 'string') return fail(info);
    const now = this.now();
    return { ok: true, value: this.insert({ ...current, id: crypto.randomUUID(), name: `${current.name} copy`.slice(0, ASSET_LIMITS.name), createdAt: now, updatedAt: now }, row.data) };
  }

  remove(id: string): boolean {
    return Number(this.db.prepare('DELETE FROM assets WHERE id = ?').run(id).changes) === 1;
  }
}
