import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#08090b',
          900: '#0d0f12',
          850: '#12151a',
          800: '#171a20',
          700: '#22262e',
          600: '#323741',
        },
        bone: {
          50: '#f7f3ec',
          100: '#efe9df',
          200: '#d9d1c4',
          300: '#b5ad9f',
          400: '#8a8479',
          500: '#625e56',
        },
        persimmon: {
          300: '#ff8a68',
          400: '#ff6b45',
          500: '#f4512c',
          600: '#d63d1b',
        },
        moss: {
          300: '#b8d8a8',
          400: '#8fbd7b',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        jp: ['var(--font-jp)', 'sans-serif'],
      },
      maxWidth: {
        shell: '1480px',
      },
      keyframes: {
        'fade-rise': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'sheet-in': {
          from: { opacity: '0', transform: 'translateY(16px) scale(0.985)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-rise': 'fade-rise 500ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 300ms ease-out both',
        'sheet-in': 'sheet-in 180ms cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};

export default config;
