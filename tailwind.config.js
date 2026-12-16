// Angular removes inline styles from shared HTML. Generate only the editor's
// supported point sizes and font stacks for the reader and draft previews.
const { min, max, families } = require('./src/app/utils/solution-fonts.json');
const solutionFonts = Object.fromEntries(Object.entries(families).map(([id, stack]) => [`gsl-${id}`, stack]));

/** @type {import('tailwindcss').Config} */
module.exports = {
  safelist: [
    ...Array.from({ length: max - min + 1 }, (_, i) => `text-[${min + i}pt]`),
    ...Object.keys(solutionFonts).map(id => `font-${id}`),
  ],
  content: [
    "./src/**/*.{html,ts}"
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        ...solutionFonts,
        Nunito: ['Nunito', 'sans-serif'],
       },
      colors:{
        worldmain:'#D7EEEF',
        worldsecond:'#865B4C'
      
      }
    },
  },
  plugins: [],
}

