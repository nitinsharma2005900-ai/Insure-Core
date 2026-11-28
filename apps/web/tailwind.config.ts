import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        emeraldDeep: '#064E3B',
        emeraldRich: '#047857',
        ivory: '#FAF8F5',
        ivoryMuted: '#F3EFE6',
        charcoal: '#111827',
        goldMuted: '#C6A15B',
      },
      fontFamily: {
        sans: ['var(--font-manrope)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
