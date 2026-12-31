/** Rules for imported images. Pure, so they can be tested without Electron. */
export type AssetCategory = 'character' | 'enemy' | 'obstacle' | 'environment';
export const ASSET_CATEGORIES: AssetCategory[] = ['character', 'enemy', 'obstacle', 'environment'];

export const ASSET_LIMITS = { fileBytes: 5 * 1024 * 1024, libraryBytes: 60 * 1024 * 1024, pixels: 4096, name: 80 };

export interface SpriteSheet {
  rows: number;
  cols: number;
  frameMs: number;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  /** 1 = fitted to the stage. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Null for a still image or an animated GIF/WebP. */
  sheet: SpriteSheet | null;
  createdAt: number;
  updatedAt: number;
}

export type AssetPatch = Partial<Pick<Asset, 'name' | 'category' | 'scale' | 'offsetX' | 'offsetY' | 'sheet'>>;

export interface ImageInfo {
  mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  width: number;
  height: number;
}

/** Identify an image by its content (never by its file name) and read its size. */
export function sniffImage(b: Uint8Array): ImageInfo | null {
  const u16be = (i: number): number => (b[i] << 8) | b[i + 1];
  const u16le = (i: number): number => b[i] | (b[i + 1] << 8);
  const u24le = (i: number): number => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const str = (i: number, n: number): string => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length < 24) return null;
  let info: ImageInfo | null = null;
  if (b[0] === 0x89 && str(1, 3) === 'PNG') info = { mime: 'image/png', width: u16be(16) * 65536 + u16be(18), height: u16be(20) * 65536 + u16be(22) };
  else if (str(0, 6) === 'GIF87a' || str(0, 6) === 'GIF89a') info = { mime: 'image/gif', width: u16le(6), height: u16le(8) };
  else if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP' && b.length >= 30) {
    const kind = str(12, 4);
    if (kind === 'VP8 ') info = { mime: 'image/webp', width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    else if (kind === 'VP8L') {
      const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0;
      info = { mime: 'image/webp', width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 };
    } else if (kind === 'VP8X') info = { mime: 'image/webp', width: u24le(24) + 1, height: u24le(27) + 1 };
  } else if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length && b[i] === 0xff) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        info = { mime: 'image/jpeg', width: u16be(i + 7), height: u16be(i + 5) };
        break;
      }
      i += 2 + u16be(i + 2);
    }
  }
  return info && info.width > 0 && info.height > 0 ? info : null;
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

export function sanitizeAsset(current: Asset, patch: AssetPatch): Asset {
  const sheet = patch.sheet === undefined ? current.sheet : patch.sheet;
  return {
    ...current,
    name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, ASSET_LIMITS.name) : current.name,
    category: ASSET_CATEGORIES.includes(patch.category as AssetCategory) ? patch.category! : current.category,
    scale: clamp(patch.scale, 0.25, 2.5, current.scale),
    offsetX: Math.round(clamp(patch.offsetX, -150, 150, current.offsetX)),
    offsetY: Math.round(clamp(patch.offsetY, -150, 150, current.offsetY)),
    sheet: sheet && {
      rows: Math.round(clamp(sheet.rows, 1, 32, 1)),
      cols: Math.round(clamp(sheet.cols, 1, 32, 1)),
      frameMs: Math.round(clamp(sheet.frameMs, 30, 2000, 120)),
    },
  };
}
