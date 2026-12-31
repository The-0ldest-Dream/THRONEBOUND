import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export { Icon };
export type { IconName };

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');

// ------------------------------------------------------------------ buttons

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ variant = 'secondary', icon, size, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; size?: 'sm'; ref?: React.Ref<HTMLButtonElement> }): React.ReactElement {
  return (
    <button type="button" className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }): React.ReactElement {
  return (
    <button type="button" className={cx('iconbtn', className)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={17} />
    </button>
  );
}

// ------------------------------------------------------------------ surfaces

export function Card({ children, className, as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'li' } & React.HTMLAttributes<HTMLElement>): React.ReactElement {
  return (
    <Tag className={cx('card', className)} {...(rest as object)}>
      {children}
    </Tag>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }): React.ReactElement {
  return (
    <header className="pagehead">
      <div>
        <h2>{title}</h2>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="pagehead-actions">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }): React.ReactElement {
  return (
    <div className="sectiontitle">
      <h3>{children}</h3>
      {hint && <p>{hint}</p>}
    </div>
  );
}

export function Badge({ tone = 'neutral', icon, className, children }: { tone?: 'neutral' | 'accent' | 'danger' | 'success' | 'warning'; icon?: IconName; className?: string; children: ReactNode }): React.ReactElement {
  return (
    <span className={cx('badge', `badge-${tone}`, className)}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }): React.ReactElement {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Banner({ tone = 'info', icon, children, onDismiss }: { tone?: 'info' | 'danger' | 'success'; icon?: IconName; children: ReactNode; onDismiss?: () => void }): React.ReactElement {
  return (
    <div className={cx('banner', `banner-${tone}`)} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon ?? (tone === 'danger' ? 'alert' : tone === 'success' ? 'check' : 'info')} size={18} />
      <div className="banner-body">{children}</div>
      {onDismiss && <IconButton icon="close" label="Dismiss" onClick={onDismiss} />}
    </div>
  );
}

// ------------------------------------------------------------------ form controls

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }): React.ReactElement {
  return (
    <label className={cx('field', className)}>
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }): React.ReactElement {
  return (
    <label className={cx('check', disabled && 'is-disabled')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="check-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }): React.ReactElement {
  const id = useId();
  return (
    <div className={cx('switchrow', disabled && 'is-disabled')}>
      <div className="switch-text">
        <label htmlFor={id}>{label}</label>
        {hint && <small>{hint}</small>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} className={cx('switch', checked && 'is-on')} onClick={() => onChange(!checked)}>
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, format, hint }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; hint?: string }): React.ReactElement {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="field slider">
      <span className="field-label">
        {label}
        <output>{format ? format(value) : value}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} style={{ ['--pct' as string]: `${pct}%` }} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string; count?: number }>; onChange: (v: T) => void; label: string }): React.ReactElement {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={cx('seg', value === o.value && 'is-active')} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ dialogs

interface ChoiceOption {
  id: string;
  label: string;
  variant?: Variant;
}
interface ChoiceOptions {
  title: string;
  message: ReactNode;
  options: ChoiceOption[];
}
interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
}
interface DialogApi {
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  /** Resolves with the chosen option id, or null if the dialog was dismissed (Escape or a click outside). */
  choose: (o: ChoiceOptions) => Promise<string | null>;
}
const DialogContext = createContext<DialogApi>({ confirm: () => Promise.resolve(false), choose: () => Promise.resolve(null) });
export const useConfirm = (): DialogApi['confirm'] => useContext(DialogContext).confirm;
export const useChoice = (): DialogApi['choose'] => useContext(DialogContext).choose;

/** Replaces window.confirm with accessible, themed dialogs. */
export function DialogProvider({ children }: { children: ReactNode }): React.ReactElement {
  const [state, setState] = useState<(ChoiceOptions & { resolve: (v: string | null) => void }) | null>(null);
  const choose = useCallback((o: ChoiceOptions) => new Promise<string | null>((resolve) => setState({ ...o, resolve })), []);
  const confirm = useCallback(
    async (o: ConfirmOptions) =>
      (await choose({ title: o.title, message: o.message, options: [{ id: 'no', label: 'Cancel', variant: 'ghost' }, { id: 'yes', label: o.confirmLabel ?? 'Confirm', variant: o.tone === 'danger' ? 'danger' : 'primary' }] })) === 'yes',
    [choose],
  );
  const close = useCallback(
    (v: string | null): void => {
      state?.resolve(v);
      setState(null);
    },
    [state],
  );
  return (
    <DialogContext.Provider value={{ confirm, choose }}>
      {children}
      {state && <ChoiceDialog {...state} onClose={close} />}
    </DialogContext.Provider>
  );
}

function ChoiceDialog({ title, message, options, onClose }: ChoiceOptions & { onClose: (v: string | null) => void }): React.ReactElement {
  const last = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    last.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose(null)}>
      <div className="dialog card" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <h3 id={titleId}>{title}</h3>
        <div className="dialog-body">{message}</div>
        <div className="dialog-actions">
          {options.map((o, i) => (
            <Button key={o.id} ref={i === options.length - 1 ? last : undefined} variant={o.variant ?? 'secondary'} onClick={() => onClose(o.id)}>
              {o.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
