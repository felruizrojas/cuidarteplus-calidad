import { createTheme } from "@mui/material";

// v2.0 · Accesibilidad para adultos mayores (NFR-USAB-1, WCAG 2.1 AA):
// - contraste ≥ 4,5:1 en textos y botones (INC-44)
// - fuente base de 16 px (INC-45)
// - controles táctiles de al menos 44 × 44 px (WCAG 2.5.5); se usan 48 px como margen
const theme = createTheme({
  palette: {
    primary: { main: "#1B6E8F" },
    secondary: { main: "#A8501F" },
    error: { main: "#B42318" },
    background: { default: "#f2f2f2", paper: "#ffffff" },
    text: { primary: "#1f2937", secondary: "#4b5563" },
  },
  typography: {
    fontFamily: "Poppins, system-ui, Avenir, Helvetica, Arial, sans-serif",
    fontSize: 16,
    htmlFontSize: 16,
    body2: { fontSize: "0.95rem" },
    caption: { fontSize: "0.875rem" },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 600 },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { textTransform: "none", borderRadius: 4, boxShadow: "none", minHeight: 48, fontSize: "1rem" },
        sizeSmall: { minHeight: 48 },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { minWidth: 48, minHeight: 48 },
      },
    },
    MuiTab: {
      styleOverrides: { root: { minHeight: 48, fontSize: "1rem", textTransform: "none" } },
    },
    MuiInputBase: {
      styleOverrides: { input: { fontSize: "1rem" } },
    },
    MuiLink: {
      defaultProps: { underline: "always" },
    },
    MuiAppBar: {
      styleOverrides: {
        root: { boxShadow: "none", borderBottom: "1px solid #e5e7eb" },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: { borderRadius: 4, border: "1px solid #eef2f7" },
      },
    },
  },
});

export default theme;
