import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        orbit: {
          primary: "#2563EB",
          navy: "#102B50",
          secondary: "#3B82F6",
          light: "#EFF6FF",
          bg: "#F8FAFC",
          card: "#FFFFFF",
          text: "#172554",
          muted: "#64748B",
          success: "#16A34A",
          danger: "#DC2626",
          border: "#E2E8F0",
          hover: "#F1F5F9",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Consolas",
          "Courier New",
          "monospace",
        ],
      },
      boxShadow: {
        card: "0 1px 3px 0 rgba(16, 43, 80, 0.05), 0 1px 2px -1px rgba(16, 43, 80, 0.05)",
        sheet: "0 10px 25px -5px rgba(16, 43, 80, 0.1), 0 8px 10px -6px rgba(16, 43, 80, 0.1)",
        excel: "0 0 0 1px #CBD5E1",
      },
    },
  },
  plugins: [],
};
export default config;
