import type { OverlaySettings } from './settings';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a window of this size sits on a display, given the anchor and margins. */
export function boundsFor(o: OverlaySettings, work: Rect): Rect {
  const width = Math.min(o.width, work.width);
  const height = Math.min(o.height, work.height);
  const x = o.anchor.endsWith('right') ? work.x + work.width - width - o.marginX : work.x + o.marginX;
  const y = o.anchor.startsWith('bottom') ? work.y + work.height - height - o.marginY : work.y + o.marginY;
  return { x: Math.round(x), y: Math.round(y), width, height };
}

/** Inverse of boundsFor: margins that would put `b` where it currently is. */
export function marginsFor(anchor: OverlaySettings['anchor'], b: Rect, work: Rect): { marginX: number; marginY: number } {
  const marginX = anchor.endsWith('right') ? work.x + work.width - (b.x + b.width) : b.x - work.x;
  const marginY = anchor.startsWith('bottom') ? work.y + work.height - (b.y + b.height) : b.y - work.y;
  return { marginX: Math.max(0, Math.round(marginX)), marginY: Math.max(0, Math.round(marginY)) };
}
