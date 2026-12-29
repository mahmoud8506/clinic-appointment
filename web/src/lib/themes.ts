/**
 * COPIED VERBATIM from clinic-appointment/src/lib/themes.ts — the app is the source.
 * Seven palettes, one per clinic, chosen in Settings and saved in the database.
 * Every page reads these CSS variables, so a theme change reaches the staff
 * screens, the patient pages and the shared card without a second design.
 */
export interface Theme {
  id: string;
  label: string;
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: 'burgundy',
    label: 'الافتراضي — عنابي وذهبي',
    vars: {
      '--rose': '#c2185b', '--rose-dark': '#a3144c', '--plum': '#6a1b9a',
      '--gold': '#c9a227',
      '--blush': '#fff9fb', '--page-bg': '#f6e9ef', '--card': '#ffffff', '--top': '#fff4f8',
      '--line': '#efe3e8', '--border': '#e8dce2', '--ink': '#2a1a22', '--muted': '#8a7b82',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#fce8ef', '--plum-bg': '#f3e9fb', '--grey-bg': '#f4eef1',
    },
  },
  {
    id: 'medical',
    label: 'أزرق طبي',
    vars: {
      '--rose': '#1565c0', '--rose-dark': '#0d47a1', '--plum': '#00695c',
      '--gold': '#f9a825',
      '--blush': '#f7fbff', '--page-bg': '#e8f1fa', '--card': '#ffffff', '--top': '#eef6ff',
      '--line': '#dce8f5', '--border': '#d5e3f2', '--ink': '#152535', '--muted': '#6b7f92',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#e3f0fb', '--plum-bg': '#e0f2f1', '--grey-bg': '#eef2f6',
    },
  },
  {
    id: 'emerald',
    label: 'زمردي',
    vars: {
      '--rose': '#1b7f5a', '--rose-dark': '#146347', '--plum': '#0f5132',
      '--gold': '#c9a227',
      '--blush': '#f7fdfa', '--page-bg': '#e6f4ee', '--card': '#ffffff', '--top': '#eefaf4',
      '--line': '#dcece4', '--border': '#d3e7dd', '--ink': '#152720', '--muted': '#6f8579',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#e2f4ec', '--plum-bg': '#e6f2ec', '--grey-bg': '#eef4f1',
    },
  },
  {
    id: 'purple',
    label: 'بنفسجي',
    vars: {
      '--rose': '#6a1b9a', '--rose-dark': '#4a148c', '--plum': '#4527a0',
      '--gold': '#c9a227',
      '--blush': '#fbf8ff', '--page-bg': '#efe7f7', '--card': '#ffffff', '--top': '#f6f0ff',
      '--line': '#e8ddf3', '--border': '#e0d3ee', '--ink': '#241a30', '--muted': '#7d7189',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#f0e6fa', '--plum-bg': '#eae4fb', '--grey-bg': '#f2eef6',
    },
  },
  {
    id: 'turquoise',
    label: 'تركواز',
    vars: {
      '--rose': '#00897b', '--rose-dark': '#00695c', '--plum': '#006064',
      '--gold': '#f9a825',
      '--blush': '#f6fdfc', '--page-bg': '#e2f3f1', '--card': '#ffffff', '--top': '#edf9f8',
      '--line': '#d9ece9', '--border': '#cfe6e3', '--ink': '#132626', '--muted': '#6d8483',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#e0f4f1', '--plum-bg': '#e0f0f1', '--grey-bg': '#eef4f3',
    },
  },
  {
    id: 'grey',
    label: 'رمادي فاتح',
    vars: {
      '--rose': '#4f5b66', '--rose-dark': '#37424c', '--plum': '#5b6773',
      '--gold': '#b08d2f',
      '--blush': '#fbfbfc', '--page-bg': '#eceef1', '--card': '#ffffff', '--top': '#f4f6f8',
      '--line': '#e4e7eb', '--border': '#dcE0e5', '--ink': '#1f262c', '--muted': '#7a848d',
      '--green': '#2e7d32', '--green-bg': '#e8f5e9',
      '--rose-bg': '#eceff2', '--plum-bg': '#e9ecef', '--grey-bg': '#f0f2f4',
    },
  },
  {
    id: 'dark',
    label: 'داكن',
    vars: {
      '--rose': '#e0518a', '--rose-dark': '#c2185b', '--plum': '#b388ff',
      '--gold': '#e0c060',
      '--blush': '#1d1a1f', '--page-bg': '#131114', '--card': '#262229', '--top': '#221e24',
      '--line': '#332e36', '--border': '#3a3440', '--ink': '#f3eef2', '--muted': '#a89fa8',
      '--green': '#66bb6a', '--green-bg': '#1f2f22',
      '--rose-bg': '#3a2530', '--plum-bg': '#2e2740', '--grey-bg': '#2a262c',
    },
  },
];

export const DEFAULT_THEME = 'burgundy';

export function applyTheme(id: string | null | undefined): void {
  const theme = THEMES.find((item) => item.id === id) ?? THEMES[0];
  const root = document.documentElement;
  for (const [name, value] of Object.entries(theme.vars)) root.style.setProperty(name, value);
  root.dataset.theme = theme.id;
}
