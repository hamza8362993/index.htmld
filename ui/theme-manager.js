import { bus } from '../core/event-bus.js';

/**
 * ThemeManager — real runtime theming via CSS custom properties. Themes are
 * plain objects mapping variable names to values; switching themes updates
 * `document.documentElement.style` directly (no CSS file swap, no flash of
 * unstyled content) and persists the choice through SettingsService.
 */
const THEMES = {
  'aurora-dark': {
    '--bg-desktop': 'radial-gradient(circle at 20% 20%, #2b1055, #0f0c29 60%, #060612)',
    '--bg-window': 'rgba(24, 26, 38, 0.92)',
    '--bg-panel': 'rgba(18, 19, 30, 0.96)',
    '--bg-elevated': 'rgba(36, 39, 58, 0.95)',
    '--text-primary': '#f2f1fb',
    '--text-secondary': '#a9a7c7',
    '--border-subtle': 'rgba(255,255,255,0.08)',
    '--accent': '#6c5ce7',
    '--accent-strong': '#8e7bf5',
    '--success': '#26de81',
    '--warning': '#ffb84d',
    '--danger': '#ff5e6c',
    '--shadow': '0 20px 60px rgba(0,0,0,0.55)',
  },
  'aurora-light': {
    '--bg-desktop': 'radial-gradient(circle at 20% 20%, #dfe6ff, #f7f8ff 60%, #ffffff)',
    '--bg-window': 'rgba(255, 255, 255, 0.92)',
    '--bg-panel': 'rgba(246, 247, 252, 0.97)',
    '--bg-elevated': 'rgba(255, 255, 255, 0.98)',
    '--text-primary': '#181a24',
    '--text-secondary': '#5b5d75',
    '--border-subtle': 'rgba(0,0,0,0.08)',
    '--accent': '#5b4bda',
    '--accent-strong': '#4838c9',
    '--success': '#12a75a',
    '--warning': '#c67e00',
    '--danger': '#d63447',
    '--shadow': '0 20px 60px rgba(30,30,60,0.15)',
  },
  'midnight-contrast': {
    '--bg-desktop': 'linear-gradient(135deg, #000000, #101820)',
    '--bg-window': 'rgba(5, 8, 12, 0.97)',
    '--bg-panel': 'rgba(0, 0, 0, 0.98)',
    '--bg-elevated': 'rgba(15, 20, 28, 0.98)',
    '--text-primary': '#ffffff',
    '--text-secondary': '#c8d6e5',
    '--border-subtle': 'rgba(255,255,255,0.18)',
    '--accent': '#00e5ff',
    '--accent-strong': '#00b8d4',
    '--success': '#00e676',
    '--warning': '#ffea00',
    '--danger': '#ff1744',
    '--shadow': '0 0 40px rgba(0,229,255,0.25)',
  },
};

export class ThemeManager {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.active = 'aurora-dark';
  }

  init(settings) {
    this.settings = settings;
    const saved = settings.get('theme.active', 'aurora-dark');
    const accent = settings.get('theme.accent');
    this.apply(saved, { accent });
    this.bus.on('settings:changed', ({ key, value }) => {
      if (key === 'theme.active') this.apply(value);
      if (key === 'theme.accent') this.setAccent(value);
      if (key === 'ui.fontScale') document.documentElement.style.setProperty('--font-scale', value);
    });
  }

  apply(themeName, { accent } = {}) {
    const theme = THEMES[themeName] || THEMES['aurora-dark'];
    const root = document.documentElement;
    for (const [key, value] of Object.entries(theme)) root.style.setProperty(key, value);
    if (accent) root.style.setProperty('--accent', accent);
    root.dataset.theme = themeName;
    this.active = themeName;
    this.bus.emit('theme:applied', { theme: themeName });
  }

  setAccent(color) {
    document.documentElement.style.setProperty('--accent', color);
    this.bus.emit('theme:accent-changed', { color });
  }

  list() {
    return Object.keys(THEMES);
  }

  registerTheme(name, variables) {
    THEMES[name] = variables;
    this.bus.emit('theme:registered', { name });
  }
}

export const themeManager = new ThemeManager();
