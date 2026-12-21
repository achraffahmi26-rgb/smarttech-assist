// Reel 60/30/10 — vert profond + rose vif, adapte clair, preview non pousse.
// 60% fond menthe pale #EEF6F1, 30% vert profond #0B3D2E/#124F3D + cartes blanches,
// 10% rose vif accent seulement: #D81B6A (texte blanc dessus), #C2185B en texte/lien.
// Sombre derive: fond vert tres profond, cartes vertes, texte pale, rose accent.
export type ThemeMode = 'light' | 'dark';

export const lightColors = {
  navy: '#0B3D2E',
  heading: '#0B3D2E',
  primary: '#D81B6A',
  accent: '#C2185B',
  accentSoft: '#FCE7F1',
  bg: '#EEF6F1',
  card: '#FFFFFF',
  cardBorder: '#D7E8DD',
  text: '#0B3D2E',
  muted: '#4A6B5D',
  border: '#D7E8DD',
  greyGreen: '#7FA693',
  green: '#177245',
  greenSoft: '#E3F2E8',
  orange: '#B45309',
  orangeSoft: '#FFF4E0',
  red: '#C81E1E',
  redSoft: '#FDECEC',
  purple: '#6D28D9',
  purpleSoft: '#F3E8FD',
  blue: '#1D6FB8',
  blueSoft: '#E5F1FA',
  teal: '#0F766E',
  tealSoft: '#E0F2F1',
  slate: '#4A6B5D',
  slateSoft: '#E7EFEA',
  quoteAmber: '#FFF4E0',
  pearl: '#EEF6F1',
  onNavySoft: '#CDE8D8',
  onNavyMid: '#A9D3BC',
  onNavyFaint: '#8FBEA4',
  amberBorder: '#F0D9A8',
  amberText: '#92400E',
  errorText: '#991B1B',
  errorBorder: '#F3C2C2',
  successText: '#14532D',
  successBorder: '#9CC7AC',
  freeBannerBg: '#E3F2E8',
  placeholder: '#5F7A6B',
  trackOff: '#CFE0D5',
  bubbleMineMeta: '#B9D8C6',
  skeleton: '#DDEAE1',
  accentSolid: '#D81B6A',
  greenSolid: '#177245',
  redSolid: '#C81E1E',
  orangeSolid: '#B45309',
  freeBannerBorder: '#B9D8C6',
  amberStrong: '#92400E',
  slateStrong: '#335244',
};

export type Palette = typeof lightColors;

export const darkColors: Palette = {
  navy: '#0E4A37',
  heading: '#EEF6F1',
  primary: '#D81B6A',
  accent: '#FF5CA8',
  accentSoft: '#3D1530',
  bg: '#06231A',
  card: '#0B3D2E',
  cardBorder: '#1E5B45',
  text: '#EEF6F1',
  muted: '#B9D8C6',
  border: '#1E5B45',
  greyGreen: '#8FBEA4',
  green: '#4ADE80',
  greenSoft: '#123B2A',
  orange: '#FFD166',
  orangeSoft: '#3D2E10',
  red: '#FF8FA3',
  redSoft: '#3D1A24',
  purple: '#C4B5FD',
  purpleSoft: '#2E1B45',
  blue: '#7DD3FC',
  blueSoft: '#12303F',
  teal: '#5EEAD4',
  tealSoft: '#123B36',
  slate: '#B9D8C6',
  slateSoft: '#123B2A',
  quoteAmber: '#3D2E10',
  pearl: '#EEF6F1',
  onNavySoft: '#CDE8D8',
  onNavyMid: '#A9D3BC',
  onNavyFaint: '#8FBEA4',
  amberBorder: '#8A6D1F',
  amberText: '#FFD166',
  errorText: '#FFB3C1',
  errorBorder: '#8A2B45',
  successText: '#86EFAC',
  successBorder: '#2F7A4D',
  freeBannerBg: '#123B2A',
  placeholder: '#8FBEA4',
  trackOff: '#1E5B45',
  bubbleMineMeta: '#B9D8C6',
  skeleton: '#14532D',
  accentSolid: '#D81B6A',
  greenSolid: '#177245',
  redSolid: '#C81E1E',
  orangeSolid: '#B45309',
  freeBannerBorder: '#2F7A4D',
  amberStrong: '#FFD166',
  slateStrong: '#EEF6F1',
};

export const colors: Palette = { ...lightColors };

let currentMode: ThemeMode = 'light';
export const getThemeMode = (): ThemeMode => currentMode;

export function applyThemeMode(mode: ThemeMode) {
  currentMode = mode;
  Object.assign(colors, mode === 'dark' ? darkColors : lightColors);
}

export const radius = 24;
export const spacing = (n: number) => n * 4;
export const shadow = {
  shadowColor: '#0B3D2E',
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 1,
};
export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};
