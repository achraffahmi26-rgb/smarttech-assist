// Quiet professional SaaS — voir docs/DESIGN-RESEARCH.md
// Mode clair = design approuvé, inchangé. Mode sombre dérivé de la même
// palette : fond bleu nuit #0B3048 (famille), texte perle #F2F0E9,
// accent turquoise. `colors` est un objet mutable : applyThemeMode() y
// copie la palette active, les écrans relisent les valeurs à chaque rendu
// (Screen s'abonne au mode et force le re-rendu de l'arbre).
export type ThemeMode = 'light' | 'dark';

export const lightColors = {
  navy: '#0B3048',
  heading: '#0B3048', // titres/texte fort (perle en sombre)
  primary: '#0B3048',
  accent: '#0E7C86', // teal, interactif/actif uniquement (<5% des pixels)
  accentSoft: '#E0F0F1',
  bg: '#F2F0E9', // pearl
  card: '#FFFFFF',
  cardBorder: '#ECE9DF',
  text: '#0B3048',
  muted: '#5B6B73',
  border: '#E3E7E5',
  greyGreen: '#A9B7B5',
  green: '#15803D',
  greenSoft: '#E7F6EC',
  orange: '#B45309',
  orangeSoft: '#FFF4E0',
  red: '#DC2626',
  redSoft: '#FDECEC',
  purple: '#9333EA',
  purpleSoft: '#F3E8FD',
  blue: '#155EEF',
  blueSoft: '#E5EDFE',
  teal: '#0E7C86',
  tealSoft: '#E0F0F1',
  slate: '#64748B',
  slateSoft: '#EDF1F5',
  quoteAmber: '#FFF4E0',
  // Jetons des anciennes valeurs codées en dur (mêmes valeurs en clair) :
  pearl: '#F2F0E9',
  onNavySoft: '#A9BECB', // texte secondaire sur fond navy
  onNavyMid: '#D7E2EA',
  onNavyFaint: '#8FA9BC',
  amberBorder: '#F0D9A8',
  amberText: '#7A4A08',
  errorText: '#8A2B2B',
  errorBorder: '#F3C2C2',
  successText: '#14663F',
  successBorder: '#BFE6D2',
  freeBannerBg: '#EAF0F2',
  placeholder: '#8A979E',
  trackOff: '#DDD8C9',
  bubbleMineMeta: '#BFD3E4',
  skeleton: '#EDF1F5',
  // Fonds pleins portant du texte blanc (contraste AA dans les 2 modes) :
  accentSolid: '#0E7C86',
  greenSolid: '#15803D',
  redSolid: '#DC2626',
  orangeSolid: '#B45309',
  freeBannerBorder: '#C4DEE0',
  amberStrong: '#9A5B13',
  slateStrong: '#475569',
};

export type Palette = typeof lightColors;

export const darkColors: Palette = {
  navy: '#0F3C5A', // surfaces navy (cartes héros/devis) sur fond plus profond
  heading: '#F2F0E9',
  primary: '#166B87', // boutons pleins : visible sur carte sombre, texte blanc OK
  accent: '#35B6C6',
  accentSoft: '#123E4A',
  bg: '#0A2A3F', // famille #0B3048, un cran plus profond que les cartes
  card: '#103A54',
  cardBorder: '#1B4A66',
  text: '#F2F0E9',
  muted: '#A9B7B5',
  border: '#1E4A63',
  greyGreen: '#A9B7B5',
  green: '#4ADE80',
  greenSoft: '#123B2A',
  orange: '#FBBF24',
  orangeSoft: '#3D2E10',
  red: '#F87171',
  redSoft: '#3D1A1E',
  purple: '#C084FC',
  purpleSoft: '#2E1B45',
  blue: '#7FB2F0',
  blueSoft: '#16324F',
  teal: '#35B6C6',
  tealSoft: '#123E4A',
  slate: '#9FB6C9',
  slateSoft: '#16364C',
  quoteAmber: '#3D2E10',
  pearl: '#F2F0E9',
  onNavySoft: '#A9BECB',
  onNavyMid: '#D7E2EA',
  onNavyFaint: '#8FA9BC',
  amberBorder: '#6B5216',
  amberText: '#FCD34D',
  errorText: '#FCA5A5',
  errorBorder: '#6B2A30',
  successText: '#86EFAC',
  successBorder: '#1E5B3C',
  freeBannerBg: '#0F3548',
  placeholder: '#8FA9BC',
  trackOff: '#1E4A63',
  bubbleMineMeta: '#BFD3E4',
  skeleton: '#16364C',
  accentSolid: '#0E7C86',
  greenSolid: '#15803D',
  redSolid: '#B91C1C',
  orangeSolid: '#B45309',
  freeBannerBorder: '#1B4A66',
  amberStrong: '#FBBF24',
  slateStrong: '#C9D6E2',
};

export const colors: Palette = { ...lightColors };

let currentMode: ThemeMode = 'light';
export const getThemeMode = (): ThemeMode => currentMode;

export function applyThemeMode(mode: ThemeMode) {
  currentMode = mode;
  Object.assign(colors, mode === 'dark' ? darkColors : lightColors);
}

export const radius = 20;
export const spacing = (n: number) => n * 4; // grille 4px
export const shadow = {
  shadowColor: '#0B3048',
  shadowOpacity: 0.05,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
};
export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};
