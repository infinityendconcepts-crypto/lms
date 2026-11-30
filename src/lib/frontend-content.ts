import "server-only";

import { cache } from "react";
import type { CSSProperties } from "react";
import { z } from "zod";
import { db } from "@/lib/db";
import { FEATURE_ICON_KEYS, HERO_IMAGES } from "@/lib/frontend-assets";

export const FRONTEND_CONTENT_KEY = "frontend_content";

function text(fallback: string, max = 1200) {
  return z.string().trim().max(max).catch(fallback);
}

function href(fallback: string) {
  return z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) =>
        !value || value.startsWith("/") || value.startsWith("#") || value.startsWith("https://"),
      { message: "Use a path, #anchor or https:// URL" }
    )
    .catch(fallback);
}

function textList(fallback: string[], maxItems = 20, maxLength = 200) {
  return z
    .array(z.string().trim().min(1).max(maxLength))
    .max(maxItems)
    .catch(fallback);
}

function color(fallback: string) {
  return z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .catch(fallback);
}

const linkSchema = z.object({
  label: text("", 120),
  href: href(""),
});

const sectionSchema = z.object({
  eyebrow: text(""),
  title: text("", 300),
  body: text("", 2000),
  ctaLabel: text(""),
  ctaHref: href(""),
});

const featureSchema = z.object({
  icon: z.enum([...FEATURE_ICON_KEYS]).catch("book"),
  title: text("", 200),
  body: text("", 600),
});

const pointSchema = z.object({
  title: text("", 200),
  body: text("", 600),
});

const statSchema = z.object({
  value: text("", 40),
  label: text("", 120),
});

export const FRONTEND_CONTENT_SCHEMA = z.object({
  site: z.object({
    productName: text("Nkanyezi", 80),
    productSuffix: text("LMS", 80),
    tagline: text(
      "A flexible, multi-tenant learning platform for schools, training teams, tutoring groups and independent teachers.",
      500
    ),
    footerCopy: text(
      "A flexible, multi-tenant learning platform for schools, training teams, tutoring groups and independent teachers.",
      500
    ),
    copyright: text("Built with Next.js, Prisma and KaTeX", 300),
    signInLabel: text("Sign in", 80),
    signUpLabel: text("Start free", 80),
    termsHref: href("/terms"),
    privacyHref: href("/privacy"),
    seoTitle: text("Nkanyezi LMS — a flexible multi-tenant LMS for every subject", 300),
    seoDescription: text(
      "A multi-tenant learning platform for schools, tutoring groups and independent teachers. Courses, lessons, assessments, grading, analytics and secure materials — with rich content support including math and LaTeX.",
      1000
    ),
    seoKeywords: textList(
      ["LMS", "learning management system", "courses", "assessments", "grading", "multi-tenant", "SaaS", "math", "LaTeX"],
      20,
      120
    ),
    nav: z
      .array(linkSchema)
      .max(12)
      .catch([
        { label: "Features", href: "#features" },
        { label: "Question types", href: "#questions" },
        { label: "Authoring & grading", href: "#authoring" },
        { label: "For schools", href: "#tenancy" },
        { label: "Pricing", href: "#pricing" },
      ]),
    footerLinks: z
      .array(linkSchema)
      .max(12)
      .catch([
        { label: "Features", href: "#features" },
        { label: "Question types", href: "#questions" },
        { label: "Authoring & grading", href: "#authoring" },
        { label: "Pricing", href: "#pricing" },
        { label: "Sign in", href: "/login" },
        { label: "Start free", href: "/signup" },
      ]),
  }),
  brand: z.object({
    primary: color("#4f46e5"),
    primaryDark: color("#4338ca"),
    ink: color("#0f172a"),
    canvas: color("#f6f7fb"),
  }),
  home: z.object({
    hero: z.object({
      badge: text("MULTI-TENANT LMS · FOR EVERY SUBJECT", 160),
      title: text("A", 80),
      highlight: text("flexible LMS", 120),
      suffix: text("for every subject you teach.", 200),
      copy: text(
        "Launch your own branded academy in minutes. Schools, training teams and independent teachers get isolated workspaces, courses and lessons, nine modern question types, auto and manual grading, analytics, and secure learning materials — with rich content support including math and LaTeX.",
        1400
      ),
      primaryLabel: text("Start 14-day trial", 120),
      primaryHref: href("/signup"),
      secondaryLabel: text("Try the live demo", 120),
      secondaryHref: href("#demo"),
      trust: textList(["No credit card", "Your logo & colours", "Cancel anytime"], 8, 120),
      slides: z
        .array(z.enum([...HERO_IMAGES]))
        .min(1)
        .max(6)
        .catch([...HERO_IMAGES]),
    }),
    marquee: z.object({
      speed: z.number().int().min(5).max(120).catch(35),
      items: textList(
        [
          "Courses & Lessons",
          "9 Question Types",
          "Auto & Manual Grading",
          "Analytics & Insights",
          "Multi-Tenant Workspaces",
          "Secure Learning Materials",
          "Rich Content & LaTeX",
          "Your Brand, Your Academy",
        ],
        20,
        120
      ),
    }),
    intro: z.object({
      eyebrow: text("Our name, our purpose", 120),
      lead: text(
        "Nkanyezi means ‘Star’ — a symbol of brilliance, hope, and limitless potential. We believe that every learner carries a unique light waiting to shine. Through education, innovation, and empowerment, we ignite curiosity, unlock potential, and unveil the star within every learner, inspiring them to shine brighter and reach beyond their dreams.",
        2000
      ),
      tagline: text("NKANYEZI – Unveiling the Star in Every Learner.", 300),
    }),
    features: sectionSchema.extend({
      cards: z
        .array(featureSchema)
        .min(1)
        .max(12)
        .catch([
          {
            icon: "book",
            title: "Rich content authoring",
            body: "Build lessons and assessments with text, media, documents and structured content — including equations and LaTeX when you need them.",
          },
          {
            icon: "layers",
            title: "Nine question types",
            body: "Multiple choice, image-based, yes/no, case studies, open-ended with rubrics, numeric, formula, blanks and matching.",
          },
          {
            icon: "users",
            title: "Real multi-tenancy",
            body: "Every school, team and solo teacher gets an isolated workspace with its own members, roles, data and branding.",
          },
          {
            icon: "clipboard",
            title: "Grading that keeps up",
            body: "Objective answers grade instantly. Case studies and long answers land in a focused manual grading queue with feedback.",
          },
          {
            icon: "chart",
            title: "Gradebook & analytics",
            body: "Per-student, per-assessment results, pass rates, insights and exports. See who needs help before it’s too late.",
          },
          {
            icon: "file",
            title: "Secure course materials",
            body: "Attach PDFs, slides, spreadsheets, images, audio and video to lessons. Private, access-controlled delivery for learners.",
          },
        ]),
    }),
    questions: sectionSchema.extend({}),
    authoring: sectionSchema.extend({
      points: z.array(pointSchema).min(1).max(8).catch([
        {
          title: "Flexible content",
          body: "Combine text, images, files and structured lessons for any topic or discipline.",
        },
        {
          title: "Math & LaTeX support",
          body: "Render equations in prompts and answers, with tools for numeric and formula questions.",
        },
        {
          title: "Auto & manual grading",
          body: "Instant results for objective types, plus a focused queue for open-ended and case-study work.",
        },
        {
          title: "Rubrics & feedback",
          body: "Score with criteria, leave per-question feedback, and return work for learner revision.",
        },
      ]),
    }),
    tenancy: sectionSchema.extend({}),
    documents: sectionSchema.extend({
      docTypes: textList(
        ["PDF", "DOCX", "PPTX", "XLSX", "CSV", "MD", "TXT", "PNG", "JPG", "SVG", "MP4", "MP3", "ZIP"],
        30,
        30
      ),
      footnote: text("Private by default · 25 MB per file · previews for PDF, images, video and audio", 300),
    }),
    pricing: sectionSchema.extend({
      footnote: text("Need district procurement, invoices or SSO? Talk to us about a custom plan.", 400),
    }),
    demo: sectionSchema.extend({}),
    finalCta: z.object({
      title: text("Your academy. Your brand. Your way.", 300),
      body: text(
        "Spin up a tenant in under a minute, invite your first class and publish your first course or assessment today.",
        1000
      ),
      primaryLabel: text("Create your workspace", 120),
      primaryHref: href("/signup"),
      secondaryLabel: text("Sign in", 120),
      secondaryHref: href("/login"),
    }),
  }),
  auth: z.object({
    badge: text("MULTI-TENANT · MATH-NATIVE · RENTABLE", 160),
    headline: text("One platform. Every school, teacher and learner its own universe.", 500),
    body: text(
      "Nkanyezi gives each workspace isolated data, its own branding, roles and billing — while learners get LaTeX math, rich case studies and instant feedback.",
      1400
    ),
    mathSample: text(
      "The roots of $ax^2+bx+c=0$ are\n\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\nAsk it as multiple choice, numeric, formula — or a full case study.",
      2000
    ),
    stats: z.array(statSchema).max(6).catch([
      { value: "9", label: "question types" },
      { value: "∞", label: "workspaces" },
      { value: "100%", label: "your brand" },
    ]),
    login: z.object({
      title: text("Welcome back", 120),
      subtitle: text("Sign in to your workspace.", 300),
      otpTitle: text("Check your email", 120),
      otpSubtitle: text("Enter the one-time code sent to {email}.", 300),
    }),
    signup: z.object({
      title: text("Start your workspace", 120),
      subtitle: text("Free for 14 days. No card required. Cancel anytime.", 300),
      trialNote: text("your 14-day trial starts today.", 300),
      legal: text("By continuing you agree to the Nkanyezi terms of service and privacy policy.", 500),
    }),
    forgot: z.object({
      title: text("Reset your password", 120),
      subtitle: text("We'll email you a secure link that expires in one hour.", 300),
    }),
    reset: z.object({
      title: text("Choose a new password", 120),
      subtitle: text("All active sessions will be signed out.", 300),
      expiredTitle: text("Link expired", 120),
      expiredBody: text("This password reset link is invalid or has already been used.", 400),
    }),
    inviteFooter: text("Secured by Nkanyezi LMS · one workspace, one identity", 300),
  }),
  onboarding: z.object({
    title: text("Create or join a workspace", 200),
    greeting: text("Hi {firstName} — you are not a member of any workspace yet.", 500),
    inviteHint: text("Have an invite link? Open it in the same browser to join an existing workspace.", 500),
    schoolLabel: text("School", 80),
    teacherLabel: text("Solo teacher", 80),
    crecheLabel: text("Creche", 80),
    crecheDescription: text("Playful, child-friendly", 120),
    submitLabel: text("Create workspace", 120),
  }),
});

export type FrontendContent = z.infer<typeof FRONTEND_CONTENT_SCHEMA>;
export type AuthCopy = FrontendContent["auth"];

const EMPTY_FRONTEND_CONTENT = {
  site: {},
  brand: {},
  home: {
    hero: {},
    marquee: {},
    intro: {},
    features: {},
    questions: {},
    authoring: {},
    tenancy: {},
    documents: {},
    pricing: {},
    demo: {},
    finalCta: {},
  },
  auth: { login: {}, signup: {}, forgot: {}, reset: {} },
  onboarding: {},
};

export const DEFAULT_FRONTEND_CONTENT: FrontendContent =
  FRONTEND_CONTENT_SCHEMA.parse(EMPTY_FRONTEND_CONTENT);

/** Uncached reader for server actions that need the latest saved value. */
export async function getStoredFrontendContent(): Promise<FrontendContent> {
  try {
    const row = await db.platformSetting.findUnique({ where: { key: FRONTEND_CONTENT_KEY } });
    if (!row?.value) return DEFAULT_FRONTEND_CONTENT;
    return FRONTEND_CONTENT_SCHEMA.parse(JSON.parse(row.value));
  } catch {
    return DEFAULT_FRONTEND_CONTENT;
  }
}

/** Cached reader shared by layouts, pages and metadata in one request. */
export const getFrontendContent = cache(getStoredFrontendContent);

function mixHex(from: string, to: string, amount: number) {
  const ratio = Math.min(1, Math.max(0, amount));
  const channels = [1, 3, 5].map((start) => {
    const a = parseInt(from.slice(start, start + 2), 16);
    const b = parseInt(to.slice(start, start + 2), 16);
    return Math.round(a + (b - a) * ratio)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

export function frontendBrandStyle(content: FrontendContent): CSSProperties {
  const primary = content.brand.primary;
  const dark = content.brand.primaryDark;
  return {
    "--color-brand-50": mixHex(primary, "#ffffff", 0.94),
    "--color-brand-100": mixHex(primary, "#ffffff", 0.88),
    "--color-brand-200": mixHex(primary, "#ffffff", 0.76),
    "--color-brand-300": mixHex(primary, "#ffffff", 0.6),
    "--color-brand-400": mixHex(primary, "#ffffff", 0.4),
    "--color-brand-500": mixHex(primary, "#ffffff", 0.16),
    "--color-brand-600": primary,
    "--color-brand-700": dark,
    "--color-brand-800": mixHex(dark, "#000000", 0.14),
    "--color-brand-900": mixHex(dark, "#000000", 0.3),
    "--color-brand-950": mixHex(dark, "#000000", 0.48),
    "--color-ink": content.brand.ink,
    "--color-canvas": content.brand.canvas,
  } as CSSProperties;
}
