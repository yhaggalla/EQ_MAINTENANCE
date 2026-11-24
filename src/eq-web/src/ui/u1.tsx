// Repair-U2 / U2-C01: React building blocks that emit the U1-approved prototype's markup and classes
// (artifacts/prototypes/p02-ui, D-245), so the working app matches the approved look. Data and permissions stay with the callers.
import { useEffect, useRef, type ReactNode } from 'react';
import { FLEET_ART, FLEET_ART_NAME, ICON_PATHS } from './u1Assets';

/** 24 x 24 stroke icon from the approved prototype set (decorative). */
export function Icon({ name, className }: { name: string; className?: string }) {
  return <svg className={`icon${className ? ` ${className}` : ''}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] ?? ICON_PATHS.info ?? '' }} />;
}

export type EqType = 'QC' | 'RTG' | 'ES';
const isType = (t: string): t is EqType => t === 'QC' || t === 'RTG' || t === 'ES';
export const fleetArtName = (type: string) => FLEET_ART_NAME[type] ?? type;
export const TYPE_LABEL: Record<string, string> = { QC: 'Quay cranes (QC)', RTG: 'Rubber-tyred gantry cranes (RTG)', ES: 'ES equipment' };

/** Flat equipment-type illustration (U1-C29). Decorative unless a label is given. */
export function FleetArt({ type, label, className }: { type: string; label?: string; className?: string }) {
  const art = FLEET_ART[isType(type) ? type : 'QC'];
  return (
    <svg className={`eq-art eq-art-${type.toLowerCase()}${className ? ` ${className}` : ''}`} viewBox={art.viewBox} preserveAspectRatio="xMidYMax meet" data-art={type}
      aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label} focusable="false" dangerouslySetInnerHTML={{ __html: art.inner }} />
  );
}

export const STATUS = {
  readyForOps: { label: 'Ready for OPS', category: 'Ready for OPS', icon: 'check-circle' },
  isolated: { label: 'Isolated', category: 'Long term isolated EQ', icon: 'octagon-x' },
} as const;
export type StatusKey = keyof typeof STATUS;
export const statusLabel = (s: string) => (s in STATUS ? STATUS[s as StatusKey].label : `Legacy: ${s || 'not recorded'}`);

/** Status badge: icon + text + colour (never colour only). */
export function StatusBadge({ status, large }: { status: string; large?: boolean }) {
  const known = status in STATUS;
  return <span className={`badge st-${known ? status : 'legacy'}${large ? ' lg' : ''}`}><Icon name={known ? STATUS[status as StatusKey].icon : 'history'} />{statusLabel(status)}</span>;
}

/** Segmented control (prototype .seg): one pressed button per value. */
export function Seg<T extends string>({ label, value, options, onChange, id }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void; id: string }) {
  return (
    <div className="field">
      <span className="label" id={id}>{label}</span>
      <div className="seg" role="group" aria-labelledby={id}>
        {options.map(([v, text]) => <button key={v || 'all'} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </div>
  );
}

export interface TileDef { k: string; n: ReactNode; text: string; icon: string; title?: string; pressed?: boolean; onClick?: () => void; extra?: ReactNode; tone?: string }

/** Fleet-style KPI tiles (U1-C31/C59/C79): a tile with onClick is a filter button. */
export function KpiTiles({ label, defs, className = 'jobs-kpis' }: { label: string; defs: TileDef[]; className?: string }) {
  return (
    <div className={`count-strip kpi-row ${className}`} role="group" aria-label={label}>
      {defs.map((d) => {
        const kids = <><span className="k-top"><span className="n">{d.n}</span>{d.extra}</span><span className="lbl"><Icon name={d.icon} className="k-label-icon" /><span>{d.text}</span></span></>;
        const cls = `count-card kpi kpi-${d.k}${d.tone ? ` ${d.tone}` : ''}`;
        return d.onClick
          ? <button key={d.k} type="button" className={cls} data-kpi={d.k} aria-pressed={!!d.pressed} title={d.title} aria-label={`${d.text}: ${typeof d.n === 'string' || typeof d.n === 'number' ? d.n : ''}${d.pressed ? ', filter on' : ''}`} onClick={d.onClick}>{kids}</button>
          : <div key={d.k} className={cls} data-kpi={d.k} title={d.title}>{kids}</div>;
      })}
    </div>
  );
}

/** Per-type summary inside a Fleet KPI tile (U1-C59): illustration above code/count. */
export function TypeCounts({ counts, label = 'Equipment type counts', title }: { counts: Array<[string, number]>; label?: string; title?: (t: string, n: number) => string }) {
  return (
    <span className="k-types" aria-label={label}>
      {counts.map(([t, n]) => (
        <span key={t} className="k-type" data-eq-type={t} aria-label={`${t}: ${n}`} title={title ? title(t, n) : `${fleetArtName(t)}: ${n}`}>
          <FleetArt type={t} /><span className="k-type-count"><span className="k-code">{t}</span><b>{n}</b></span>
        </span>
      ))}
    </span>
  );
}

export function Notice({ tone, icon, children, role }: { tone: 'info' | 'warn' | 'error' | 'ok'; icon?: string; children: ReactNode; role?: 'status' | 'alert' }) {
  return <div className={`notice ${tone}`} role={role}><Icon name={icon ?? (tone === 'error' ? 'alert' : tone === 'warn' ? 'alert' : tone === 'ok' ? 'check-circle' : 'info')} /><div>{children}</div></div>;
}

/**
 * Modal dialog in the prototype's dlg-head / dlg-body / dlg-foot layout. Escape and the close button call onClose; focus moves into
 * the dialog when it opens and back to the opener when it closes.
 *
 * Repair-U2e / N1: as in the U1 prototype (dialogs.js trapFocus), Escape is handled on keydown (preventDefault + stopPropagation +
 * onClose), so the browser's close watcher never closes a dialog React keeps open (Chrome closes a modal natively on a repeated
 * Escape without user activation, after one prevented cancel). The native cancel/close events remain a safety net: a cancel that
 * cannot be prevented, or any other native close while the component is still mounted, re-opens the element and calls onClose, so
 * the DOM and React state never diverge. onClose decides what happens (close, or keep open behind a guard).
 */
export function Dialog({ title, onClose, children, foot, wide, labelledBy = 'dlg-title' }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; labelledBy?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const show = () => { try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); } };
    if (!dlg.open) show();
    const first = dlg.querySelector<HTMLElement>('.dlg-body input:not([disabled]), .dlg-body select:not([disabled]), .dlg-body textarea, .dlg-body button:not([disabled])');
    first?.focus();
    let disposed = false;
    let lastFocus: HTMLElement | null = first ?? null;
    const focusin = (e: FocusEvent) => { if (e.target instanceof HTMLElement && dlg.contains(e.target)) lastFocus = e.target; };
    const keydown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
      e.preventDefault(); e.stopPropagation(); close.current();
    };
    const cancel = (e: Event) => { if (!e.cancelable) return; e.preventDefault(); close.current(); }; // not cancelable: handled on close
    const closed = () => {
      if (disposed || !dlg.isConnected || dlg.open) return;
      show();
      if (lastFocus?.isConnected) lastFocus.focus();
      close.current();
    };
    dlg.addEventListener('focusin', focusin);
    dlg.addEventListener('keydown', keydown);
    dlg.addEventListener('cancel', cancel);
    dlg.addEventListener('close', closed);
    return () => {
      disposed = true;
      dlg.removeEventListener('focusin', focusin); dlg.removeEventListener('keydown', keydown); dlg.removeEventListener('cancel', cancel); dlg.removeEventListener('close', closed);
      try { if (dlg.open) dlg.close(); } catch { /* closed */ }
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={labelledBy} style={wide ? { width: 'min(980px, calc(100vw - 1.5rem))' } : undefined}>
      <div className="dlg">
        <div className="dlg-head"><h2 id={labelledBy}>{title}</h2><button type="button" className="btn-sm" aria-label="Close dialog" onClick={onClose}><Icon name="x" /></button></div>
        <div className="dlg-body">{children}</div>
        {foot ? <div className="dlg-foot">{foot}</div> : null}
      </div>
    </dialog>
  );
}

/** Formats a business date (yyyy-mm-dd) the prototype way: 12 Aug 2026. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
}
const tzDT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const tzT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
/** Audit instant in Asia/Colombo, prototype short form (23 Nov 2026 14:49). */
export const fmtInstant = (utc: string | number | null | undefined) => (utc ? tzDT.format(new Date(utc)).replace(',', '') : '—');
export const fmtTime = (utc: string | number | null | undefined) => (utc ? tzT.format(new Date(utc)) : '—');
export const plural = (n: number, one: string, many?: string) => `${n} ${n === 1 ? one : many ?? `${one}s`}`;
