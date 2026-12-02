const config = {
  // Next's Turbopack build uses @tailwindcss/turbopack (see next.config.ts).
  // The webpack dev fallback (used on platforms without Turbopack support) needs
  // the PostCSS plugin so Tailwind utilities are still generated.
  plugins:
    process.env.TAILWIND_POSTCSS === "1"
      ? { "@tailwindcss/postcss": {} }
      : {},
};

export default config;
