// Quiet professional SaaS — voir docs/DESIGN-RESEARCH.md
export const colors = {
  navy: '#0B3048',
  primary: '#0B3048',
  accent: '#0E7C86', // teal, interactif/actif uniquement (<5% des pixels)
  accentSoft: '#E0F0F1',
  bg: '#F2F0E9', // pearl
  card: '#FFFFFF',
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
};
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
