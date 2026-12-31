import type { CountdownLayout, Remaining } from './types';
import { formatInline } from './format';

/**
 * Pick the layout that actually fits the widget size. The user's preferred
 * layout is used when it fits; otherwise it degrades inline -> blocks -> compact.
 * Compact always fits.
 */
export function chooseLayout(
  preferred: CountdownLayout,
  widthPx: number,
  heightPx: number,
  remaining: Remaining,
  showTitle: boolean,
): CountdownLayout {
  const titleH = showTitle ? 18 : 0;
  const inlineChars = formatInline(remaining).length;
  const fits = {
    inline: widthPx >= inlineChars * 7.6 + 24 && heightPx >= 34 + titleH,
    blocks: widthPx >= 170 + String(remaining.days).length * 6 && heightPx >= 44 + titleH,
    compact: true,
  };
  const order: CountdownLayout[] = ['inline', 'blocks', 'compact'];
  for (const layout of order.slice(order.indexOf(preferred))) {
    if (fits[layout]) return layout;
  }
  return 'compact';
}
