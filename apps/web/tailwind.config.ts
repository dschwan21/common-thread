import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "../../packages/ui/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        source: ["var(--font-source)"],
        author: ["var(--font-author)"],
        machine: ["var(--font-machine)"],
      },
      colors: {
        "subject-red": "var(--subject-red)",
        "subject-gold": "var(--subject-gold)",
        "subject-blue": "var(--subject-blue)",
        "subject-green": "var(--subject-green)",
        "subject-violet": "var(--subject-violet)",
        "subject-teal": "var(--subject-teal)",
      },
    },
  },
  plugins: [],
};

export default config;
