import { useEffect, useState } from 'react';
import type { Asset } from '../../core/assets';

/** Draws an imported image the same way in the Workshop preview and on Home. */
export function AssetSprite({ asset, src, box = 190, animate = true }: { asset: Asset; src: string; box?: number; animate?: boolean }): React.ReactElement {
  const sheet = asset.sheet;
  const frames = sheet ? sheet.rows * sheet.cols : 1;
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (!sheet || frames < 2 || !animate || document.documentElement.dataset.reduceMotion === 'true') return;
    const t = window.setInterval(() => setFrame((f) => (f + 1) % frames), sheet.frameMs);
    return () => window.clearInterval(t);
  }, [sheet?.rows, sheet?.cols, sheet?.frameMs, frames, animate, src]); // eslint-disable-line react-hooks/exhaustive-deps

  const fw = asset.width / (sheet?.cols ?? 1), fh = asset.height / (sheet?.rows ?? 1);
  const fit = Math.min(box / fw, box / fh);
  const w = fw * fit, h = fh * fit;
  const transform = `translate(${asset.offsetX}px, ${asset.offsetY}px) scale(${asset.scale})`;
  if (!sheet) return <img className="sprite" src={src} width={w} height={h} alt={asset.name} draggable={false} style={{ transform }} />;
  const col = frame % sheet.cols, row = Math.floor(frame / sheet.cols);
  return <div className="sprite" role="img" aria-label={asset.name} data-frame={frame} style={{ width: w, height: h, transform, backgroundImage: `url(${src})`, backgroundSize: `${w * sheet.cols}px ${h * sheet.rows}px`, backgroundPosition: `${-col * w}px ${-row * h}px` }} />;
}

/** Load one asset (details and picture) on demand; nothing is loaded at start-up. */
export function useAsset(id: string | null): { asset: Asset; src: string } | null {
  const [loaded, setLoaded] = useState<{ asset: Asset; src: string } | null>(null);
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    if (!id) return;
    void Promise.all([window.thronebound.assets.list(), window.thronebound.assets.data(id)]).then(([list, src]) => {
      const asset = list.find((a) => a.id === id);
      if (alive && asset && src) setLoaded({ asset, src });
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return loaded;
}
