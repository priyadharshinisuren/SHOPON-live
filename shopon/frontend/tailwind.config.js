/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"TikTok Sans"', '"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        shopon: {
          pink: '#FF2D78',
          red: '#FE2C55',
          cyan: '#25F4EE',
          grey: '#F4F4F5',
        },
      },
    },
  },
  plugins: [],
};
