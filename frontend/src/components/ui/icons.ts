// Tracés des icônes : ceux de la maquette, plus quelques-uns dans le même style.

export interface IconDef {
  paths: string[]
  /** Icône pleine (flamme, avion) au lieu d'un trait. */
  fill?: boolean
}

export const ICONS = {
  home: { paths: ['M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'] },
  globe: {
    paths: [
      'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z',
      'M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
    ],
  },
  passport: {
    paths: [
      'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      'M12 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
      'M9 17h6',
    ],
  },
  duo: {
    paths: [
      'M9 4a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
      'M2.5 20a6.5 6.5 0 0 1 13 0',
      'M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
    ],
  },
  gear: {
    paths: [
      'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
      'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    ],
  },
  speaker: { paths: ['M4 9v6h4l5 4V5L8 9z', 'M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14'] },
  slow: { paths: ['M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16z', 'M12 9v4l2 2M9 2h6'] },
  mic: {
    paths: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0 0 14 0M12 18v3'],
  },
  check: { paths: ['M5 12.5l4.5 4.5L19 7.5'] },
  retry: { paths: ['M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5'] },
  close: { paths: ['M6 6l12 12M18 6L6 18'] },
  back: { paths: ['M15 5l-7 7 7 7'] },
  flame: {
    fill: true,
    paths: ['M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z'],
  },
  plane: {
    fill: true,
    paths: [
      'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
    ],
  },
  offline: {
    paths: [
      'M3 3l18 18',
      'M8.5 8.6A5.5 5.5 0 0 0 6 13.5 4 4 0 0 0 6.5 21H17M20.6 17.6A4 4 0 0 0 18 11a6 6 0 0 0-8.3-5.4',
    ],
  },
  star: {
    paths: ['M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1L3.2 9.4l6.1-.8z'],
  },
  'star-full': {
    fill: true,
    paths: ['M12 1.9l3.1 6.2 6.9 1-5 4.8 1.2 6.9-6.2-3.3-6.2 3.3L7 13.9 2 9.1l6.9-1z'],
  },
  hotel: { paths: ['M3 21V7l9-4 9 4v14M9 21v-6h6v6M7 10h2M15 10h2'] },
} satisfies Record<string, IconDef>

export type IconName = keyof typeof ICONS
