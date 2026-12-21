/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        spotify: {
          green: '#1DB954',
          greenHover: '#1ed760',
        },
        twitch: {
          purple: '#9146FF',
          purpleHover: '#a970ff',
        },
      },
      keyframes: {
        slideUpFade: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        pulseBar: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
      animation: {
        slideUpFade: 'slideUpFade 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        pulseBar1: 'pulseBar 0.9s ease-in-out infinite',
        pulseBar2: 'pulseBar 0.7s ease-in-out 0.2s infinite',
        pulseBar3: 'pulseBar 1.1s ease-in-out 0.4s infinite',
      },
    },
  },
  plugins: [],
};

