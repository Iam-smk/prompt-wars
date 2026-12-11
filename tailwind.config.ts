import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        arena: {
          bg: '#060913',
          surface: '#0C1222',
          elevated: '#111A30',
          border: '#1E293B',
          muted: '#64748B',
        },
        violet: {
          glow: '#8B5CF6',
          electric: '#7C3AED',
        },
        cyan: {
          neon: '#22D3EE',
          electric: '#06B6D4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 30px -8px rgba(124, 58, 237, 0.35)',
        'glow-cyan': '0 0 24px -8px rgba(34, 211, 238, 0.3)',
      },
    },
  },
  plugins: [],
};

export default config;
