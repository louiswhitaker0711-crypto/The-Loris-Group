import { lk, lks } from './look';
// Legacy static palette — kept for the few modules that import it directly
// (app/_layout.tsx fallback, app/login.tsx). Mirrors the light brand palette
// in ThemeContext (Vertex brand system).
export const colors = {
  // Primary — the brand green
  primary: lk('#1d4fa8'),
  primaryLight: lk('#245dca'),
  primaryDark: lk('#0c2340'),
  onPrimary: '#FFFFFF',
  onAccent: '#FFFFFF',

  // Page field + card faces (mirrors lightColors in ThemeContext)
  page: lk('#eef4fa'),
  background: lk('#f8fbfe'),
  surface: lk('#f0f5fa'),
  surfaceAlt: lk('#dbe6f0'),

  // Text — forest ink
  text: lk('#12294a'),
  textSecondary: lk('#2a425e'),
  textMuted: lk('#51657f'),
  textLight: '#FFFFFF',

  ink: lk('#0c2340'),
  inkText: lk('#eef4fa'),
  inkMuted: lk('#b3c5da'),
  glass: lk('rgba(238,244,250,0.80)'),
  glassBorder: 'rgba(255,255,255,0.85)',
  glow: lk('rgba(10,155,203,0.45)'),
  trackBg: lk('#d1deeb'),
  depthShadow: lks('0 14px 30px -10px rgba(12,35,64,0.28), 0 2px 6px rgba(12,35,64,0.10), inset 0 1px 0 rgba(255,255,255,0.7)'),
  // The Vertex X / loader dots: forest on light surfaces; markOnInk on dark blocks.
  markColor: lk('#1d4fa8'),
  markOnInk: lk('#22d0ec'),
  titleGradient: [lk('#1d4fa8'), lk('#1d4fa8'), lk('#1d4fa8')] as readonly string[],

  // Status colors
  sgreen: '#059669',
  sgreenBg: '#D1FAE5',
  green: '#10B981',
  greenBg: '#DCFCE7',
  yellow: '#D97706',
  yellowBg: '#FEF3C7',
  red: '#DC2626',
  redBg: '#FEE2E2',

  // Neutrals — sage-tinted borders
  border: lk('#cbd8e6'),
  borderDark: lk('#9eb4ce'),
  shadow: lk('rgba(12, 35, 64, 0.22)'),

  // Accent
  accent: lk('#086381'),
  info: lk('#2563A8'),
};

export const statusColors = {
  'S-GREEN': { bg: colors.sgreenBg, text: colors.sgreen },
  'Green': { bg: colors.greenBg, text: colors.green },
  'Yellow': { bg: colors.yellowBg, text: colors.yellow },
  'Red': { bg: colors.redBg, text: colors.red },
  'Pending': { bg: colors.surfaceAlt, text: colors.textSecondary },
  'In Progress': { bg: colors.surfaceAlt, text: colors.primary },
  'Awaiting Outcome': { bg: lk('#ddeaf6'), text: colors.primary },
  'Completed': { bg: colors.greenBg, text: colors.green },
};

export const getStatusColor = (status: string) => {
  return statusColors[status as keyof typeof statusColors] || statusColors['Pending'];
};
