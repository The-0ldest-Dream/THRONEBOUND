/**
 * The date/time display preference, applied everywhere a date is shown.
 * "system" keeps the locale's readable style; the explicit formats are used as chosen.
 */
import { formatDate, formatTime, wallClock, type DateFormat, type TimeFormat } from '../../core/datetime';
import { getSystemTimeZone } from '../../core/timezone';

let dateFormat: DateFormat = 'system';
let timeFormat: TimeFormat = 'system';

export function setDisplayFormats(d: DateFormat, t: TimeFormat): void {
  dateFormat = d;
  timeFormat = t;
}
export const displayFormats = (): { dateFormat: DateFormat; timeFormat: TimeFormat } => ({ dateFormat, timeFormat });

export function fmtDate(ts: number): string {
  return dateFormat === 'system' ? new Date(ts).toLocaleDateString([], { dateStyle: 'medium' }) : formatDate(wallClock(ts, getSystemTimeZone()).date, dateFormat);
}
export function fmtDateTime(ts: number): string {
  return `${fmtDate(ts)}, ${formatTime(wallClock(ts, getSystemTimeZone()).time, timeFormat)}`;
}
/** A stored wall-clock date and time, as typed for a countdown in its own zone. */
export const fmtWall = (date: string, time: string): string => `${formatDate(date, dateFormat)} ${formatTime(time, timeFormat)}`;
