import type { Config } from "tailwindcss"
import animate from "tailwindcss-animate"

/**
 * Colours and type come from governmentcollegeibadan.com, so the portal reads
 * as part of the school's site:
 *   maroon  #680009  buttons, social icons, the crest's red quarters
 *   navy    #002F67  headings, top bar, the crest's blue quarters
 *   gold    #BF9543  highlights and the banner band
 *   ink     #001938  footer
 * Headings are Roboto Condensed and body text Roboto, as on the site.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1rem", screens: { "2xl": "1280px" } },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        success: { DEFAULT: "hsl(var(--success))", foreground: "hsl(var(--success-foreground))" },
        warning: { DEFAULT: "hsl(var(--warning))", foreground: "hsl(var(--warning-foreground))" },
        maroon: { 50: "#fbeaec", 100: "#f4cdd1", 600: "#994048", 700: "#702833", DEFAULT: "#680009", 900: "#3f0006" },
        navy: { 50: "#e8eef7", 100: "#c7d5ea", 600: "#1d4f8c", DEFAULT: "#002F67", 900: "#001938" },
        gold: { 50: "#faf4e8", 100: "#f1e3c4", DEFAULT: "#BF9543", 700: "#906726" },
      },
      fontFamily: {
        sans: ["var(--font-roboto)", "system-ui", "sans-serif"],
        heading: ["var(--font-roboto-condensed)", "var(--font-roboto)", "sans-serif"],
        display: ["var(--font-montserrat)", "var(--font-roboto)", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [animate],
}

export default config
