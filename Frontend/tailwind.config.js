/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Peacock Dry Cleaning — cohesive executive palette
        pine: '#0F5C56', // Primary: Deep Peacock Teal
        marigold: '#D97706', // Accent: Warm Burnished Gold
        cream: '#F4F7F6', // Surface: Soft Pearl Slate
        ink: '#0F172A', // Text: Slate 900
        rust: '#DC2626', // Error: Clean Crimson
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'ui-sans-serif', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
