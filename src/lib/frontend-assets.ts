/** Allowlisted assets for platform-managed frontend content. */

export const HERO_IMAGES = [
  "/hero-background.jpg",
  "/hero-slide-2.jpg",
  "/hero-slide-3.jpg",
] as const;

export type HeroImage = (typeof HERO_IMAGES)[number];

export const FEATURE_ICON_KEYS = [
  "book",
  "layers",
  "users",
  "clipboard",
  "chart",
  "file",
] as const;

export type FeatureIconKey = (typeof FEATURE_ICON_KEYS)[number];

export type FeatureCardContent = {
  icon: FeatureIconKey;
  title: string;
  body: string;
};

export const FEATURE_ICON_LABELS: Record<FeatureIconKey, string> = {
  book: "Book",
  layers: "Layers",
  users: "Users",
  clipboard: "Clipboard",
  chart: "Chart",
  file: "File",
};
