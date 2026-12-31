import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  DATE_PLACEHOLDER, SHORTCUTS, addDays, addMonths, formatDate, formatTime, joinTime, monthGrid, parseDateInput, parseKey, parseTimeInput,
  resolveDateFormat, resolveTimeFormat, shortcutValue, splitTime, toKey, wallClock, weekdayOf,
} from '../../core/datetime';
import { getSystemTimeZone } from '../../core/timezone';
import { displayFormats } from './formats';
import { Icon } from './Icon';

/** A floating panel attached to a field. It is drawn on the body, flips upwards and stays on screen, so nothing clips it. */
function Popover({ anchor, onClose, label, children }: { anchor: RefObject<HTMLElement | null>; onClose: (refocus: boolean) => void; label: string; children: ReactNode }): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const p = ref.current;
    if (!a || !p) return;
    const w = p.offsetWidth, h = p.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    const below = a.bottom + 6, above = a.top - h - 6;
    const top = below + h <= vh - 8 ? below : above >= 8 ? above : Math.max(8, vh - h - 8);
    setPos({ top, left: Math.max(8, Math.min(a.left, vw - w - 8)) });
  }, [anchor]);

  useLayoutEffect(place, [place, children]);
  useEffect(() => {
    const outside = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(false);
    };
    // Escape also works while the focus is still in the field or on its button.
    const escape = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose(true);
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('mousedown', outside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, onClose, place]);

  return createPortal(
    <div
      ref={ref}
      className="popover"
      role="dialog"
      aria-label={label}
      style={pos ? { top: pos.top, left: pos.left } : { opacity: 0, top: 0, left: 0 }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose(true);
        }
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}

function usePicker(): { open: boolean; setOpen: (v: boolean) => void; close: (refocus: boolean) => void; box: RefObject<HTMLDivElement | null>; trigger: RefObject<HTMLButtonElement | null> } {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  }, []);
  return { open, setOpen, close, box, trigger };
}

/** A labelled input with a button that opens a picker. Typing works too. */
function PickerShell(p: { label: string; error?: string; icon: 'calendar' | 'clock'; text: string; placeholder: string; onText: (s: string) => void; onBlur: () => void; open: boolean; onToggle: () => void; box: RefObject<HTMLDivElement | null>; trigger: RefObject<HTMLButtonElement | null>; children: ReactNode }): React.ReactElement {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{p.label}</label>
      <div className={`picker${p.error ? ' has-error' : ''}${p.open ? ' is-open' : ''}`} ref={p.box}>
        <input id={id} value={p.text} placeholder={p.placeholder} autoComplete="off" spellCheck={false} aria-invalid={Boolean(p.error)}
          onChange={(e) => p.onText(e.target.value)} onBlur={p.onBlur}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!p.open) p.onToggle();
            }
          }} />
        <button type="button" ref={p.trigger} className="picker-btn" aria-label={`Open ${p.label.toLowerCase()} picker`} aria-expanded={p.open} onClick={p.onToggle}>
          <Icon name={p.icon} size={17} />
        </button>
      </div>
      {p.error && <span className="field-error" role="alert">{p.error}</span>}
      {p.children}
    </div>
  );
}

export function DateField({ label, value, onChange, error }: FieldProps): React.ReactElement {
  const fmt = displayFormats().dateFormat;
  const pk = usePicker();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <PickerShell
      label={label} error={error} icon="calendar" box={pk.box} trigger={pk.trigger} open={pk.open} onToggle={() => pk.setOpen(!pk.open)}
      text={draft ?? formatDate(value, fmt)} placeholder={DATE_PLACEHOLDER[resolveDateFormat(fmt)]}
      onText={(s) => {
        setDraft(s);
        // Unreadable text is passed through so the form's normal validation can explain it.
        onChange(parseDateInput(s, fmt) ?? s.trim());
      }}
      onBlur={() => setDraft(null)}
    >
      {pk.open && (
        <Popover anchor={pk.box} onClose={pk.close} label={`Choose ${label.toLowerCase()}`}>
          <Calendar value={value} onPick={(v) => { setDraft(null); onChange(v); pk.close(true); }} />
        </Popover>
      )}
    </PickerShell>
  );
}

function Calendar({ value, onPick }: { value: string; onPick: (key: string) => void }): React.ReactElement {
  const today = wallClock(Date.now(), getSystemTimeZone()).date;
  const selected = parseKey(value) ? value : null;
  const [focus, setFocus] = useState(selected ?? today);
  const view = parseKey(focus)!;
  const weekStart: 0 | 1 = resolveDateFormat(displayFormats().dateFormat) === 'mdy' ? 0 : 1;
  const grid = useRef<HTMLDivElement>(null);
  const move = useRef(true); // focus the day on open and after keyboard moves, not after using the month/year menus

  useEffect(() => {
    if (move.current) grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus();
    move.current = false;
  }, [focus]);

  const go = (next: string, keepFocus: boolean): void => {
    if (parseKey(next)!.y < 1970) return;
    move.current = keepFocus;
    setFocus(next);
  };
  const onKey = (e: ReactKeyboardEvent): void => {
    const lead = (weekdayOf(focus) - weekStart + 7) % 7;
    const to: Record<string, () => string> = {
      ArrowLeft: () => addDays(focus, -1), ArrowRight: () => addDays(focus, 1), ArrowUp: () => addDays(focus, -7), ArrowDown: () => addDays(focus, 7),
      Home: () => addDays(focus, -lead), End: () => addDays(focus, 6 - lead),
      PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1), PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
    };
    if (to[e.key]) {
      e.preventDefault();
      go(to[e.key](), true);
    }
  };

  const monthName = (m: number): string => new Date(Date.UTC(2001, m - 1, 1)).toLocaleDateString([], { month: 'long', timeZone: 'UTC' });
  const dayName = (wd: number): string => new Date(Date.UTC(2023, 0, 1 + wd)).toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' }).slice(0, 2);
  const thisYear = parseKey(today)!.y;
  const first = Math.min(view.y, thisYear - 5), last = Math.max(view.y, thisYear + 30);
  const cells = monthGrid(view.y, view.m, weekStart);
  const setMonth = (y: number, m: number): void => go(addMonths(focus, (y - view.y) * 12 + (m - view.m)), false);

  return (
    <div className="cal">
      <div className="cal-head">
        <button type="button" className="cal-nav prev" aria-label="Previous month" onClick={() => go(addMonths(focus, -1), false)}><Icon name="chevron" size={16} /></button>
        <select aria-label="Month" value={view.m} onChange={(e) => setMonth(view.y, Number(e.target.value))}>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
        </select>
        <select aria-label="Year" value={view.y} onChange={(e) => setMonth(Number(e.target.value), view.m)}>
          {Array.from({ length: last - first + 1 }, (_, i) => <option key={i} value={first + i}>{first + i}</option>)}
        </select>
        <button type="button" className="cal-nav next" aria-label="Next month" onClick={() => go(addMonths(focus, 1), false)}><Icon name="chevron" size={16} /></button>
      </div>
      <div className="cal-grid" role="grid" ref={grid} onKeyDown={onKey}>
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="cal-wd" role="columnheader">{dayName((weekStart + i) % 7)}</span>)}
        {cells.map((key) => {
          const c = parseKey(key)!;
          const cls = ['cal-day', c.m !== view.m && 'is-outside', key === today && 'is-today', key === selected && 'is-selected', key < today && 'is-past'].filter(Boolean).join(' ');
          return (
            <button key={key} type="button" role="gridcell" data-day={key} className={cls} tabIndex={key === focus ? 0 : -1} aria-selected={key === selected} aria-current={key === today ? 'date' : undefined}
              aria-label={new Date(Date.UTC(c.y, c.m - 1, c.d)).toLocaleDateString([], { dateStyle: 'full', timeZone: 'UTC' })} onClick={() => onPick(key)}>
              {c.d}
            </button>
          );
        })}
      </div>
      <div className="pop-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPick('')}>Clear</button>
        <button type="button" className="btn btn-secondary btn-sm cal-today" onClick={() => onPick(toKey(parseKey(today)!))}>Today</button>
      </div>
    </div>
  );
}

export function TimeField({ label, value, onChange, error }: FieldProps): React.ReactElement {
  const fmt = displayFormats().timeFormat;
  const pk = usePicker();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <PickerShell
      label={label} error={error} icon="clock" box={pk.box} trigger={pk.trigger} open={pk.open} onToggle={() => pk.setOpen(!pk.open)}
      text={draft ?? formatTime(value, fmt)} placeholder={resolveTimeFormat(fmt) === '12' ? 'h:mm AM' : 'HH:mm'}
      onText={(s) => {
        setDraft(s);
        onChange(parseTimeInput(s) ?? s.trim());
      }}
      onBlur={() => setDraft(null)}
    >
      {pk.open && (
        <Popover anchor={pk.box} onClose={pk.close} label={`Choose ${label.toLowerCase()}`}>
          <Clock value={value} hour12={resolveTimeFormat(fmt) === '12'} onPick={(v) => { setDraft(null); onChange(v); }} onDone={() => pk.close(true)} />
        </Popover>
      )}
    </PickerShell>
  );
}

function Clock({ value, hour12, onPick, onDone }: { value: string; hour12: boolean; onPick: (v: string) => void; onDone: () => void }): React.ReactElement {
  const t = splitTime(value);
  const h = t?.h ?? 9, min = t?.min ?? 0;
  const pm = h >= 12;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const hours = hour12 ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ({ v: (n % 12) + (pm ? 12 : 0), text: String(n) })) : Array.from({ length: 24 }, (_, n) => ({ v: n, text: pad(n) }));
  return (
    <div className="clock">
      <div className="clock-cols">
        <Column label="Hour" options={hours} selected={h} autoFocus onSelect={(v) => onPick(joinTime(v, min))} />
        <Column label="Minute" options={Array.from({ length: 60 }, (_, n) => ({ v: n, text: pad(n) }))} selected={min} onSelect={(v) => onPick(joinTime(h, v))} />
        {hour12 && <Column label="AM or PM" options={[{ v: 0, text: 'AM' }, { v: 1, text: 'PM' }]} selected={pm ? 1 : 0} onSelect={(v) => onPick(joinTime((h % 12) + v * 12, min))} />}
      </div>
      <div className="pop-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onPick(''); onDone(); }}>Clear</button>
        <button type="button" className="btn btn-primary btn-sm clock-done" onClick={() => { if (!t) onPick(joinTime(h, min)); onDone(); }}>Done</button>
      </div>
    </div>
  );
}

/** A scrollable list box: click, or Up/Down/Home/End to change the value. */
function Column({ label, options, selected, onSelect, autoFocus }: { label: string; options: Array<{ v: number; text: string }>; selected: number; onSelect: (v: number) => void; autoFocus?: boolean }): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.is-selected');
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2 + el.clientHeight / 2;
  }, [selected]);
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <div
      ref={ref} className="clock-col" role="listbox" tabIndex={0} aria-label={label} aria-activedescendant={`${id}-${selected}`}
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.v === selected);
        const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 : null;
        if (next === null) return;
        e.preventDefault();
        onSelect(options[(next + options.length) % options.length].v);
      }}
    >
      {options.map((o) => (
        <div key={o.v} id={`${id}-${o.v}`} role="option" aria-selected={o.v === selected} className={`clock-opt${o.v === selected ? ' is-selected' : ''}`} onClick={() => onSelect(o.v)}>{o.text}</div>
      ))}
    </div>
  );
}

/** Quick choices that only fill the date and time fields. */
export function DateShortcuts({ zone, onPick, onCustom }: { zone: string; onPick: (date: string, time: string) => void; onCustom: () => void }): React.ReactElement {
  return (
    <div className="chips shortcuts" role="group" aria-label="Quick date and time">
      {SHORTCUTS.map((s) => (
        <button key={s.id} type="button" className="chip" onClick={() => { const v = shortcutValue(s.id, Date.now(), zone); onPick(v.date, v.time); }}>{s.label}</button>
      ))}
      <button type="button" className="chip" onClick={(e) => { onCustom(); (e.currentTarget.closest('form')?.querySelector('.picker-btn') as HTMLButtonElement | null)?.click(); }}>Custom…</button>
    </div>
  );
}
