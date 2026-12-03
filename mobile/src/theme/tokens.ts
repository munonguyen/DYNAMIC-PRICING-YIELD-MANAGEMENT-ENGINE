import { Platform } from 'react-native';

export const COLORS = {
  forest: '#16422C',
  forestDark: '#0B2217',
  forestMid: '#1E563A',
  mint: '#E7F7D4',
  mintInk: '#204E18',
  ink: '#0F172A',
  bodyInk: '#334155',
  muted: '#64748B',
  subtleText: '#94A3B8',
  sky: '#0E4F7E',
  skySoft: '#EFF6FB',
  white: '#FFFFFF',
  canvas: '#F6F7F5',
  surfaceSoft: '#F8FAF8',
  forestSoft: '#F1F6F2',
  border: '#E2E8F0',
  borderLight: '#F1F5F9',
  coral: '#D9532F',
  coralSoft: '#FEF3EF',
  amberBg: '#FFFBEB',
  amberBorder: '#F5D67B',
  amberText: '#92400E',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  success: '#16A34A',
  successBg: '#ECFDF5',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  heroTitle: { fontSize: 23, fontWeight: '800' as const, lineHeight: 30, letterSpacing: -0.5 },
  screenTitle: { fontSize: 19, fontWeight: '800' as const, lineHeight: 25, letterSpacing: -0.35 },
  sectionTitle: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22, letterSpacing: -0.2 },
  cardTitle: { fontSize: 14.5, fontWeight: '700' as const, lineHeight: 20, letterSpacing: -0.15 },
  body: { fontSize: 13.5, fontWeight: '400' as const, lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 17 },
  micro: { fontSize: 10.5, fontWeight: '600' as const, lineHeight: 14 },
} as const;

export const SHADOWS = {
  soft: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 8,
    },
    android: { elevation: 1 },
    default: {},
  }),
  card: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.06,
      shadowRadius: 18,
    },
    android: { elevation: 3 },
    default: {},
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#0B2217',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.2,
      shadowRadius: 24,
    },
    android: { elevation: 8 },
    default: {},
  }),
} as const;
