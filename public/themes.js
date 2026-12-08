// Themes (Settings → Appearance). The CSS for each lives in app.css under html[data-theme="…"].
// Charts and the sources map draw their own colors, so their palettes live here.
// "night" is the original Constellation look and the default; it has no data-theme attribute.
export const THEMES = [
  ['night', 'Constellation Night (default)'],
  ['polaris', 'Polaris Glass (dark)'],
  ['eclipse', 'Eclipse Glass (light)'],
  ['dusk', 'Dusk (warm, low blue)'],
  ['paper', 'Quiet Paper (low stimulation)'],
];
export const THEME_IDS = THEMES.map((t) => t[0]);

const PALETTES = {
  night: {
    ramp: ['#5D86BF', '#7FA3D6', '#A9C4E8', '#D4E2F4', '#FFFFFF'], age: ['#FFFFFF', '#E8C27A', '#E58A6E', '#B5523C', '#8E3B2A', '#6E2C1F'],
    cats: ['#FFFFFF', '#A9C4E8', '#E8C27A', '#5D86BF', '#E58A6E', '#D4E2F4', '#B5523C', '#7FA3D6'], grey: '#4A5668', yes: '#E8C27A', no: '#5D86BF',
    line: '#fff', on: '#FFFFFF', off: '#C9D8EE', offText: '#93A4BF', empty: 'rgba(255,255,255,.1)', barAlpha: '26',
  },
  polaris: {
    ramp: ['#5B7FE0', '#7AA2F5', '#9CC8FF', '#C3B5FF', '#EEF2FA'], age: ['#EEF2FA', '#F2C97D', '#F29A84', '#D9705A', '#B85A48', '#8E4436'],
    cats: ['#EEF2FA', '#9CC8FF', '#F2C97D', '#7AA2F5', '#F29A84', '#C3B5FF', '#D9705A', '#8FE3C0'], grey: '#4A5470', yes: '#F2C97D', no: '#7AA2F5',
    line: '#EEF2FA', on: '#EEF2FA', off: '#98A3B8', offText: '#98A3B8', empty: 'rgba(255,255,255,.1)', barAlpha: '26',
  },
  eclipse: {
    ramp: ['#9DB8E3', '#6F95D3', '#4A78C4', '#2F63B5', '#1B3F7A'], age: ['#2F63B5', '#B07A10', '#C85A3A', '#A8402A', '#86311F', '#62241A'],
    cats: ['#18202E', '#2F63B5', '#B07A10', '#6F95D3', '#C85A3A', '#9DB8E3', '#86311F', '#1E7A5A'], grey: '#A3ABB8', yes: '#B07A10', no: '#4A78C4',
    line: '#18202E', on: '#18202E', off: '#586377', offText: '#586377', empty: 'rgba(0,0,0,.08)', barAlpha: '59',
  },
  dusk: {
    ramp: ['#6E8A69', '#8FAE8A', '#B5CBA9', '#DCD3BF', '#FFF4E6'], age: ['#FFF4E6', '#EDB65F', '#E58C6C', '#C0664A', '#9A4F39', '#74392A'],
    cats: ['#FFF4E6', '#9FBF9A', '#EDB65F', '#7E9C79', '#E58C6C', '#DCD3BF', '#C0664A', '#B5CBA9'], grey: '#5A4E44', yes: '#EDB65F', no: '#8FAE8A',
    line: '#EFE6DA', on: '#EFE6DA', off: '#A8998A', offText: '#A8998A', empty: 'rgba(255,255,255,.08)', barAlpha: '26',
  },
  paper: {
    ramp: ['#A9C4BD', '#7FA69D', '#5A8A80', '#3F6E66', '#2A4D47'], age: ['#3F6E66', '#B88A2E', '#C0674F', '#A54630', '#83371F', '#5F2A18'],
    cats: ['#2B2824', '#3F6E66', '#B88A2E', '#7FA69D', '#C0674F', '#A9C4BD', '#83371F', '#6A645A'], grey: '#C9C1B2', yes: '#B88A2E', no: '#5A8A80',
    line: '#2B2824', on: '#2B2824', off: '#6A645A', offText: '#6A645A', empty: 'rgba(0,0,0,.08)', barAlpha: '59',
  },
};
// Browser-bar color for each theme (meta theme-color).
const BAR = { night: '#070B14', polaris: '#0B1020', eclipse: '#E8EDF5', dusk: '#16120F', paper: '#F3F0E9' };

export const currentTheme = () => (THEME_IDS.includes(document.documentElement.dataset.theme) ? document.documentElement.dataset.theme : 'night');
export const palette = () => PALETTES[currentTheme()];

export function applyTheme(id) {
  const t = THEME_IDS.includes(id) ? id : 'night';
  if (t === 'night') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t]);
  try { localStorage.setItem('constellation:theme', t); } catch { /* fine */ }
}
