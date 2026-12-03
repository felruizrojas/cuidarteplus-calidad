/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // v2.0 (INC-44): tonos con contraste ≥ 4,5:1 sobre blanco (WCAG 2.1 AA, criterio 1.4.3)
        primary: "#1B6E8F",
        secondary: "#A8501F",
      },
      fontFamily: {
        sans: ["Poppins", "Arial", "sans-serif"],
      },
      fontSize: {
        base: "16px" /* v2.0 (INC-45): fuente base legible para adultos mayores */,
      },
    },
  },
  plugins: [],
};
