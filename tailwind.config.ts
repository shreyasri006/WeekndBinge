import type { Config } from 'tailwindcss';

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        paper: v('paper'),
        surface: v('surface'),
        sunken: v('sunken'),
        ink: v('ink'),
        muted: v('muted'),
        faint: v('faint'),
        line: v('line'),
        accent: v('accent'),
        'accent-ink': v('accent-ink'),
        'accent-soft': v('accent-soft'),
        watching: v('watching'),
        hold: v('hold'),
        dropped: v('dropped'),
        danger: v('danger'),
      },
      fontFamily: {
        display: ['"Newsreader Variable"', 'Newsreader', 'Georgia', '"Noto Serif"', 'serif'],
        sans: ['"Hanken Grotesk Variable"', '"Hanken Grotesk"', 'system-ui', '-apple-system', '"Segoe UI"', '"Noto Sans"', 'sans-serif'],
      },
      borderRadius: { stub: '10px', poster: '6px' },
      boxShadow: {
        lift: '0 1px 0 rgb(var(--shadow) / 0.05), 0 8px 24px -12px rgb(var(--shadow) / 0.25)',
        pop: '0 12px 40px -12px rgb(var(--shadow) / 0.45)',
      },
      maxWidth: { prose: '68ch' },
      transitionTimingFunction: { out: 'cubic-bezier(.2,.8,.2,1)' },
    },
  },
  plugins: [],
} satisfies Config;
