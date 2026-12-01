/**
 * TezHelp design tokens. Mirrors "Design system v1" on the design canvas.
 * Change values here, never hard-code colors in screens.
 */
export const color = {
  ink: '#16181D',
  ink2: '#3F444B',
  muted: '#5B6068',
  line: '#E4E2DA',
  lineSoft: '#EFEDE6',
  lineStrong: '#D5D2C8',
  canvas: '#F5F4EF',
  surface: '#FFFFFF',
  stone: '#ECEAE3',
  photo: '#DCD9CF',
  teal700: '#0F6B5B',
  teal900: '#0A4E42',
  teal50: '#E3F1EC',
  tealLine: '#CFE7DF',
  mint: '#7FD3BE',
  onDarkMuted: '#C9CCD2',
  darkRaised: '#2A2D34',
  saffron600: '#D9730D',
  saffron700: '#A34A06',
  saffron800: '#8A3D05',
  saffron50: '#FDEBD8',
  blue800: '#1D4A85',
  blue50: '#E3ECF8',
  disabledText: '#8A8E95',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 40 } as const;
export const radius = { s: 8, m: 12, l: 16, pill: 999 } as const;

/** Minimum touch target in px (WCAG / platform guidance). */
export const touch = 44;

export const font = {
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
} as const;

export const type = {
  display: { fontFamily: font.display, fontSize: 28, lineHeight: 32 },
  h1: { fontFamily: font.display, fontSize: 26, lineHeight: 30 },
  title: { fontFamily: font.display, fontSize: 20, lineHeight: 24 },
  body: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: font.bodySemi, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: font.bodySemi, fontSize: 13, lineHeight: 18 },
  meta: { fontFamily: font.body, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: font.bodySemi, fontSize: 11, lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase' as const },
} as const;

export type TypeVariant = keyof typeof type;
