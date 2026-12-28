/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // neutral surfaces
        ink: {
          50: '#f6f7f8',
          100: '#eceef1',
          200: '#d5d9e0',
          300: '#b0b8c4',
          400: '#7d8798',
          500: '#5b6472',
          600: '#454d5a',
          700: '#363d48',
          800: '#23272f',
          850: '#1a1e25',
          900: '#14171d',
          950: '#0f1115',
        },
        // warm copper accent
        tinto: {
          50: '#fdf5ef',
          100: '#fae7d8',
          200: '#f3cbae',
          300: '#eaa67d',
          400: '#e07e4e',
          500: '#d4602f',
          600: '#bc4a22',
          700: '#9c391c',
          800: '#7e301c',
          900: '#68291a',
          950: '#39120a',
        },
        wine: {
          400: '#c2606f',
          500: '#a8434f',
          600: '#8a3038',
        },
      },
    },
  },
  plugins: [],
};
