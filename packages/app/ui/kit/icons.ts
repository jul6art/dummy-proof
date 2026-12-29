type Shape =
  | string
  | { cx: number; cy: number; r: number }
  | { x: number; y: number; width: number; height: number; rx: number };

/** Drawn on a grid of 24, with a stroke of 2 and no fill. A string is the data of a path. */
const drawings = {
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  check: ['m5 12 5 5 9-10'],
  cross: ['M6 6l12 12M18 6 6 18'],
  'arrow-up': ['M12 19V5M6 11l6-6 6 6'],
  'arrow-down': ['M12 5v14M6 13l6 6 6-6'],
  'arrow-right': ['M5 12h14M13 6l6 6-6 6'],
  'arrow-left': ['M19 12H5M11 6l-6 6 6 6'],
  copy: [
    { x: 9, y: 9, width: 11, height: 11, rx: 2 },
    'M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3',
  ],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z'],
  terminal: [{ x: 3, y: 4, width: 18, height: 16, rx: 3 }, 'm7 10 3 2-3 2M13 15h4'],
  search: [{ cx: 11, cy: 11, r: 7 }, 'm20 20-3.5-3.5'],
  sun: [
    { cx: 12, cy: 12, r: 4 },
    'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ],
  sound: ['M11 5 6 9H3v6h3l5 4V5Z', 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'],
  'sound-off': ['M11 5 6 9H3v6h3l5 4V5Z', 'm16 9 6 6M22 9l-6 6'],
  sliders: [
    'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1',
    { cx: 15, cy: 6, r: 2 },
    { cx: 9, cy: 12, r: 2 },
    { cx: 17, cy: 18, r: 2 },
  ],
  stop: [{ x: 6, y: 6, width: 12, height: 12, rx: 2 }],
  message: ['M4 5h16v11H9l-5 4V5Z'],
  bell: ['M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0'],
  external: ['M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5'],
  away: ['M10 4H5v16h5M9 12h11M16 8l4 4-4 4'],
  reload: ['M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6'],
  phone: [{ x: 7, y: 3, width: 10, height: 18, rx: 2 }, 'M11 18h2'],
  screen: [{ x: 3, y: 4, width: 18, height: 12, rx: 2 }, 'M8 20h8M12 16v4'],
  file: ['M7 3h7l4 4v14H7V3Z', 'M14 3v4h4'],
  clock: [{ cx: 12, cy: 12, r: 9 }, 'M12 7v5l3 2'],
  lock: [{ x: 5, y: 11, width: 14, height: 9, rx: 2 }, 'M8 11V8a4 4 0 0 1 8 0v3'],
  download: ['M12 4v11M7 11l5 5 5-5M5 20h14'],
  help: [{ cx: 12, cy: 12, r: 9 }, 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h0'],
  pin: ['M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11Z'],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof drawings;

export const icons: Record<IconName, Shape[]> = drawings;
