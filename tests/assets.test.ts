import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sniffImage } from '../src/core/assets';
import { AssetStore } from '../src/main/asset-store';
import { openDatabase, exportDatabase } from '../src/main/database';

const png = new Uint8Array(fs.readFileSync('resources/brand.png'));
const gif = new Uint8Array(Buffer.from('474946383961' + '0300' + '0200' + '00'.repeat(20), 'hex'));
const jpeg = new Uint8Array(Buffer.from('ffd8ffe000104a46494600010100000100010000' + 'ffc0001108' + '0021' + '0042' + '03' + '00'.repeat(12), 'hex'));
const webp = new Uint8Array(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8X'), Buffer.from('0a000000000000006300003100 00'.replace(/ /g, ''), 'hex'), Buffer.alloc(4)]));

describe('image detection is by content', () => {
  it('reads type and size of PNG, GIF, JPEG and WebP', () => {
    expect(sniffImage(png)).toEqual({ mime: 'image/png', width: 128, height: 128 });
    expect(sniffImage(gif)).toEqual({ mime: 'image/gif', width: 3, height: 2 });
    expect(sniffImage(jpeg)).toEqual({ mime: 'image/jpeg', width: 66, height: 33 });
    expect(sniffImage(webp)).toEqual({ mime: 'image/webp', width: 100, height: 50 });
  });
  it('refuses other files, including SVG and renamed text', () => {
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('just some text pretending to be a picture'))).toBeNull();
    expect(sniffImage(new Uint8Array(3))).toBeNull();
  });
});

describe('asset library', () => {
  it('imports, edits, replaces, duplicates, deletes and persists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-as-'));
    const file = path.join(dir, 'tb.sqlite');
    const db = openDatabase(file);
    const store = new AssetStore(db);
    const added = store.add('  Knight  ', 'character', png);
    if (!added.ok) throw new Error();
    expect(added.value).toMatchObject({ name: 'Knight', width: 128, scale: 1, sheet: null });
    const up = store.update(added.value.id, { name: 'Sir', scale: 99, offsetX: -999, sheet: { rows: 0, cols: 4, frameMs: 1 } });
    expect(up.ok && up.value).toMatchObject({ name: 'Sir', scale: 2.5, offsetX: -150, sheet: { rows: 1, cols: 4, frameMs: 30 } });
    const copy = store.duplicate(added.value.id);
    expect(copy.ok && copy.value.name).toBe('Sir copy');
    const rep = store.replace(added.value.id, gif);
    expect(rep.ok && rep.value).toMatchObject({ mime: 'image/gif', name: 'Sir' });
    expect(store.dataUrl(added.value.id)!.startsWith('data:image/gif;base64,')).toBe(true);
    const out = path.join(dir, 'export.sqlite');
    exportDatabase(db, out);
    db.close();
    const again = openDatabase(out);
    expect(new AssetStore(again).list().map((a) => a.name)).toEqual(['Sir', 'Sir copy']); // exports carry the images
    expect(new AssetStore(again).remove(added.value.id)).toBe(true);
    expect(new AssetStore(again).list()).toHaveLength(1);
    again.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('refuses oversized and non-image files', () => {
    const db = openDatabase(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tb-as-')), 'x.sqlite'));
    const store = new AssetStore(db);
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(png.subarray(0, 24));
    expect(store.add('big', 'enemy', big).ok).toBe(false);
    expect(store.add('text', 'enemy', new TextEncoder().encode('not an image, definitely not')).ok).toBe(false);
    expect(store.list()).toHaveLength(0);
    db.close();
  });
});
