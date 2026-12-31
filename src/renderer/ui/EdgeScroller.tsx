import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Icon } from './Icon';

const NEAR = 56; // px from an edge that reveals its handle

/**
 * A horizontal scroller with edge handles. A handle stays hidden until the
 * pointer is near that edge, it has keyboard focus, or the edge is tapped, and
 * only exists while there is something to scroll to on that side. Trackpads,
 * touch and Shift + wheel scroll natively; a plain wheel scrolls sideways when
 * the page itself has nothing left to scroll vertically.
 */
export function EdgeScroller({ children, label, className = '', scroller, wheel = 'spare' }: { children: ReactNode; label: string; className?: string; scroller?: RefObject<HTMLDivElement | null>; wheel?: 'spare' | 'always' }): React.ReactElement {
  const own = useRef<HTMLDivElement>(null);
  const ref = scroller ?? own;
  const [can, setCan] = useState({ left: false, right: false });
  const [near, setNear] = useState<'left' | 'right' | null>(null);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const next = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 };
    setCan((c) => (c.left === next.left && c.right === next.right ? c : next));
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const onWheel = (e: WheelEvent): void => {
      if (e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const page = el.closest('.page');
      const pageCanMove = wheel === 'spare' && page && (e.deltaY > 0 ? page.scrollTop + page.clientHeight < page.scrollHeight - 2 : page.scrollTop > 0);
      const canMove = e.deltaY > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 4 : el.scrollLeft > 4;
      if (pageCanMove || !canMove) return;
      e.preventDefault();
      el.scrollBy({ left: wheel === 'always' ? e.deltaY : Math.sign(e.deltaY) * el.clientWidth, behavior: wheel === 'always' ? 'auto' : 'smooth' });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [ref, measure, wheel]);
  useEffect(measure);

  const reveal = (e: React.PointerEvent<HTMLDivElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    setNear(e.clientX - r.left < NEAR ? 'left' : r.right - e.clientX < NEAR ? 'right' : null);
  };
  const move = (dir: -1 | 1): void => {
    const el = ref.current!;
    el.scrollBy({ left: dir * el.clientWidth * (wheel === 'always' ? 0.7 : 1), behavior: document.documentElement.dataset.reduceMotion === 'true' ? 'auto' : 'smooth' });
  };

  return (
    <div className={`edge ${className}`} onPointerMove={reveal} onPointerDown={reveal} onPointerLeave={(e) => e.pointerType !== 'touch' && setNear(null)}>
      {(['left', 'right'] as const).map((side) => (
        <button key={side} type="button" className={`edge-handle ${side}${near === side ? ' is-near' : ''}`} hidden={!can[side]} aria-label={`Scroll ${label} ${side}`} onClick={() => move(side === 'left' ? -1 : 1)}>
          <Icon name="chevron" size={18} />
        </button>
      ))}
      <div className="edge-scroll" ref={ref} onScroll={measure}>{children}</div>
    </div>
  );
}
