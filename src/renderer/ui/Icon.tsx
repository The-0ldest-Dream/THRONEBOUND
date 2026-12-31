import type { SVGProps } from 'react';

/** Hand-drawn 24px stroke icons, all sharing one visual language (1.6px round strokes). */
const PATHS = {
  crown: 'M3.5 8.5 7.5 12 12 5l4.5 7 4-3.5L19 18H5L3.5 8.5ZM5 21h14',
  hourglass: 'M6 3h12M6 21h12M7.5 3v3.6c0 1.4.9 2.7 2.2 3.4L12 12l-2.3 2c-1.3.7-2.2 2-2.2 3.4V21m9-18v3.6c0 1.4-.9 2.7-2.2 3.4L12 12l2.3 2c1.3.7 2.2 2 2.2 3.4V21',
  tasks: 'M9.5 6H20M9.5 12H20M9.5 18H20M4 6l1.2 1.2L7.4 5M4 12l1.2 1.2L7.4 11M4 18l1.2 1.2 2.2-2.2',
  monitor: 'M3 5h18v11.5H3V5ZM8.5 20.5h7M12 16.5v4',
  shield: 'M12 3 20 6v6c0 4.7-3.3 7.9-8 9-4.7-1.1-8-4.3-8-9V6l8-3Z',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19.5 8.5l-4-4L4 16v4ZM13.5 6.5l4 4',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  archive: 'M3.5 5h17v4h-17V5ZM5 9v10.5h14V9M10 13h4',
  restore: 'M4 12a8 8 0 1 1 2.6 5.9M4 19v-5.5h5.5',
  trash: 'M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  skull: 'M12 3.5c-4.1 0-7.5 2.9-7.5 6.9 0 2.3 1.1 4.2 2.9 5.4V19h3v-2h3.2v2h3v-3.2c1.8-1.2 2.9-3.1 2.9-5.4 0-4-3.4-6.9-7.5-6.9Z',
  flag: 'M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12',
  clock: 'M12 7.5V12l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  bell: 'M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5L6 17ZM10 20h4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  folder: 'M3 6.5h6l2 2.5h10V19H3V6.5Z',
  alert: 'M12 4 21.5 20h-19L12 4ZM12 10v4.5M12 17.2v.01',
  info: 'M12 11v6M12 7.5v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  close: 'M6 6l12 12M18 6 6 18',
  calendar: 'M4 6h16v14H4V6ZM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.5-2.1-.6-1.3.3-2.6 1.8-2.6H18a2.8 2.8 0 0 0 2.8-2.8C20.8 6.9 16.9 3.5 12 3.5ZM7.5 11.5v.01M10 8v.01M14.5 8v.01',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  chevron: 'm6 9 6 6 6-6',
  sword: 'M14.5 4.5 20.5 3.5l-1 6-9.5 9.5-3.5-3.5 9.5-9.5ZM6.5 15.5l-3 3M3.5 20.5l2-2M9.5 18.5l-2 2',
  grip: 'M9 6v.01M9 12v.01M9 18v.01M15 6v.01M15 12v.01M15 18v.01',
  home: 'M4 11.5 12 4l8 7.5M6 10v10h12V10M10 20v-5h4v5',
  chart: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  search: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13ZM15.5 15.5 20 20',
  target: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18ZM12 16.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9ZM12 12v.01',
  refresh: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5.5h-5.5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={PATHS[name]} />
      {name === 'skull' && (
        <>
          <circle cx="9.2" cy="11" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="14.8" cy="11" r="1.2" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}
