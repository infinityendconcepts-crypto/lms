"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { FEATURE_ICON_KEYS, HERO_IMAGES, type FeatureIconKey, type HeroImage } from "@/lib/frontend-assets";
import {
  FRONTEND_CONTENT_KEY,
  FRONTEND_CONTENT_SCHEMA,
  getStoredFrontendContent,
  type FrontendContent,
} from "@/lib/frontend-content";

const SECTIONS = ["site", "brand", "home", "auth", "onboarding"] as const;
type Section = (typeof SECTIONS)[number];

function sectionFromForm(formData: FormData): Section {
  const value = String(formData.get("section") ?? "");
  return SECTIONS.includes(value as Section) ? (value as Section) : "site";
}

function raw(formData: FormData, key: string, max = 1200) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function withFallback(value: string, fallback: string) {
  return value || fallback;
}

function lines(formData: FormData, key: string, maxItems: number, maxLength = 200) {
  return String(formData.get(key) ?? "")
    .split("\n")
    .map((line) => line.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

function validHref(value: string) {
  return !value || value.startsWith("/") || value.startsWith("#") || value.startsWith("https://");
}

function linkLines(
  formData: FormData,
  key: string,
  fallback: { label: string; href: string }[]
) {
  const links = lines(formData, key, 12, 500)
    .map((line) => {
      const separator = line.indexOf("|");
      const label = (separator < 0 ? line : line.slice(0, separator)).trim().slice(0, 120);
      const href = (separator < 0 ? "" : line.slice(separator + 1)).trim().slice(0, 500);
      return { label, href };
    })
    .filter((link) => link.label && validHref(link.href));
  return links.length ? links : fallback;
}

function colorValue(formData: FormData, key: string, fallback: string) {
  const value = raw(formData, key, 20);
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function numberValue(formData: FormData, key: string, fallback: number, min: number, max: number) {
  const value = Number(raw(formData, key, 20));
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function featureCards(current: FrontendContent["home"]["features"]["cards"], formData: FormData) {
  const icons = formData.getAll("featureIcon").map((v) => String(v ?? ""));
  const titles = formData.getAll("featureTitle").map((v) => String(v ?? ""));
  const bodies = formData.getAll("featureBody").map((v) => String(v ?? ""));
  const cards = titles
    .map((title, index) => ({
      icon: (FEATURE_ICON_KEYS as readonly string[]).includes(icons[index] ?? "")
        ? (icons[index] as FeatureIconKey)
        : "book" as FeatureIconKey,
      title: title.trim().slice(0, 200),
      body: (bodies[index] ?? "").trim().slice(0, 600),
    }))
    .filter((card) => card.title || card.body)
    .slice(0, 12);
  return cards.length ? cards : current;
}

function pointRows(current: FrontendContent["home"]["authoring"]["points"], formData: FormData) {
  const titles = formData.getAll("pointTitle").map((v) => String(v ?? ""));
  const bodies = formData.getAll("pointBody").map((v) => String(v ?? ""));
  const points = titles
    .map((title, index) => ({
      title: title.trim().slice(0, 200),
      body: (bodies[index] ?? "").trim().slice(0, 600),
    }))
    .filter((point) => point.title || point.body)
    .slice(0, 8);
  return points.length ? points : current;
}

function statRows(current: FrontendContent["auth"]["stats"], formData: FormData) {
  const values = formData.getAll("statValue").map((v) => String(v ?? ""));
  const labels = formData.getAll("statLabel").map((v) => String(v ?? ""));
  const stats = values
    .map((value, index) => ({
      value: value.trim().slice(0, 40),
      label: (labels[index] ?? "").trim().slice(0, 120),
    }))
    .filter((stat) => stat.value || stat.label)
    .slice(0, 6);
  return stats.length ? stats : current;
}

function slideRows(current: FrontendContent["home"]["hero"]["slides"], formData: FormData) {
  const slides = lines(formData, "slides", 6, 120).filter((slide): slide is HeroImage =>
    (HERO_IMAGES as readonly string[]).includes(slide)
  );
  return slides.length ? slides : current;
}

function parseSite(current: FrontendContent, formData: FormData): FrontendContent["site"] {
  return {
    ...current.site,
    productName: withFallback(raw(formData, "productName", 80), current.site.productName),
    productSuffix: withFallback(raw(formData, "productSuffix", 80), current.site.productSuffix),
    tagline: withFallback(raw(formData, "tagline", 500), current.site.tagline),
    footerCopy: withFallback(raw(formData, "footerCopy", 500), current.site.footerCopy),
    copyright: withFallback(raw(formData, "copyright", 300), current.site.copyright),
    signInLabel: withFallback(raw(formData, "signInLabel", 80), current.site.signInLabel),
    signUpLabel: withFallback(raw(formData, "signUpLabel", 80), current.site.signUpLabel),
    termsHref: raw(formData, "termsHref", 500) || current.site.termsHref,
    privacyHref: raw(formData, "privacyHref", 500) || current.site.privacyHref,
    seoTitle: withFallback(raw(formData, "seoTitle", 300), current.site.seoTitle),
    seoDescription: withFallback(raw(formData, "seoDescription", 1000), current.site.seoDescription),
    seoKeywords: lines(formData, "seoKeywords", 20, 120),
    nav: linkLines(formData, "nav", current.site.nav),
    footerLinks: linkLines(formData, "footerLinks", current.site.footerLinks),
  };
}

function parseBrand(current: FrontendContent, formData: FormData): FrontendContent["brand"] {
  return {
    primary: colorValue(formData, "primary", current.brand.primary),
    primaryDark: colorValue(formData, "primaryDark", current.brand.primaryDark),
    ink: colorValue(formData, "ink", current.brand.ink),
    canvas: colorValue(formData, "canvas", current.brand.canvas),
  };
}

function parseHome(current: FrontendContent, formData: FormData): FrontendContent["home"] {
  const hero = current.home.hero;
  const features = current.home.features;
  const authoring = current.home.authoring;
  const documents = current.home.documents;
  const pricing = current.home.pricing;
  return {
    hero: {
      badge: withFallback(raw(formData, "heroBadge", 160), hero.badge),
      title: withFallback(raw(formData, "heroTitle", 80), hero.title),
      highlight: withFallback(raw(formData, "heroHighlight", 120), hero.highlight),
      suffix: withFallback(raw(formData, "heroSuffix", 200), hero.suffix),
      copy: withFallback(raw(formData, "heroCopy", 1400), hero.copy),
      primaryLabel: withFallback(raw(formData, "heroPrimaryLabel", 120), hero.primaryLabel),
      primaryHref: raw(formData, "heroPrimaryHref", 500) || hero.primaryHref,
      secondaryLabel: withFallback(raw(formData, "heroSecondaryLabel", 120), hero.secondaryLabel),
      secondaryHref: raw(formData, "heroSecondaryHref", 500) || hero.secondaryHref,
      trust: lines(formData, "trust", 8, 120),
      slides: slideRows(hero.slides, formData),
    },
    marquee: {
      speed: numberValue(formData, "marqueeSpeed", current.home.marquee.speed, 5, 120),
      items: lines(formData, "marqueeItems", 20, 120),
    },
    intro: {
      eyebrow: withFallback(raw(formData, "introEyebrow", 120), current.home.intro.eyebrow),
      lead: withFallback(raw(formData, "introLead", 2000), current.home.intro.lead),
      tagline: withFallback(raw(formData, "introTagline", 300), current.home.intro.tagline),
    },
    features: {
      eyebrow: withFallback(raw(formData, "featuresEyebrow", 120), features.eyebrow),
      title: withFallback(raw(formData, "featuresTitle", 300), features.title),
      body: withFallback(raw(formData, "featuresBody", 2000), features.body),
      ctaLabel: raw(formData, "featuresCtaLabel", 120),
      ctaHref: raw(formData, "featuresCtaHref", 500),
      cards: featureCards(features.cards, formData),
    },
    questions: {
      eyebrow: withFallback(raw(formData, "questionsEyebrow", 120), current.home.questions.eyebrow),
      title: withFallback(raw(formData, "questionsTitle", 300), current.home.questions.title),
      body: withFallback(raw(formData, "questionsBody", 2000), current.home.questions.body),
      ctaLabel: withFallback(raw(formData, "questionsCtaLabel", 120), current.home.questions.ctaLabel),
      ctaHref: raw(formData, "questionsCtaHref", 500) || current.home.questions.ctaHref,
    },
    authoring: {
      eyebrow: withFallback(raw(formData, "authoringEyebrow", 120), authoring.eyebrow),
      title: withFallback(raw(formData, "authoringTitle", 300), authoring.title),
      body: withFallback(raw(formData, "authoringBody", 2000), authoring.body),
      ctaLabel: raw(formData, "authoringCtaLabel", 120),
      ctaHref: raw(formData, "authoringCtaHref", 500),
      points: pointRows(authoring.points, formData),
    },
    tenancy: {
      eyebrow: withFallback(raw(formData, "tenancyEyebrow", 120), current.home.tenancy.eyebrow),
      title: withFallback(raw(formData, "tenancyTitle", 300), current.home.tenancy.title),
      body: withFallback(raw(formData, "tenancyBody", 2000), current.home.tenancy.body),
      ctaLabel: raw(formData, "tenancyCtaLabel", 120),
      ctaHref: raw(formData, "tenancyCtaHref", 500),
    },
    documents: {
      eyebrow: withFallback(raw(formData, "documentsEyebrow", 120), documents.eyebrow),
      title: withFallback(raw(formData, "documentsTitle", 300), documents.title),
      body: withFallback(raw(formData, "documentsBody", 2000), documents.body),
      ctaLabel: raw(formData, "documentsCtaLabel", 120),
      ctaHref: raw(formData, "documentsCtaHref", 500),
      docTypes: lines(formData, "docTypes", 30, 30),
      footnote: withFallback(raw(formData, "documentsFootnote", 300), documents.footnote),
    },
    pricing: {
      eyebrow: withFallback(raw(formData, "pricingEyebrow", 120), pricing.eyebrow),
      title: withFallback(raw(formData, "pricingTitle", 300), pricing.title),
      body: withFallback(raw(formData, "pricingBody", 2000), pricing.body),
      ctaLabel: raw(formData, "pricingCtaLabel", 120),
      ctaHref: raw(formData, "pricingCtaHref", 500),
      footnote: withFallback(raw(formData, "pricingFootnote", 400), pricing.footnote),
    },
    demo: {
      eyebrow: withFallback(raw(formData, "demoEyebrow", 120), current.home.demo.eyebrow),
      title: withFallback(raw(formData, "demoTitle", 300), current.home.demo.title),
      body: withFallback(raw(formData, "demoBody", 2000), current.home.demo.body),
      ctaLabel: raw(formData, "demoCtaLabel", 120),
      ctaHref: raw(formData, "demoCtaHref", 500),
    },
    finalCta: {
      title: withFallback(raw(formData, "finalTitle", 300), current.home.finalCta.title),
      body: withFallback(raw(formData, "finalBody", 1000), current.home.finalCta.body),
      primaryLabel: withFallback(raw(formData, "finalPrimaryLabel", 120), current.home.finalCta.primaryLabel),
      primaryHref: raw(formData, "finalPrimaryHref", 500) || current.home.finalCta.primaryHref,
      secondaryLabel: withFallback(raw(formData, "finalSecondaryLabel", 120), current.home.finalCta.secondaryLabel),
      secondaryHref: raw(formData, "finalSecondaryHref", 500) || current.home.finalCta.secondaryHref,
    },
  };
}

function parseAuth(current: FrontendContent, formData: FormData): FrontendContent["auth"] {
  return {
    ...current.auth,
    badge: withFallback(raw(formData, "authBadge", 160), current.auth.badge),
    headline: withFallback(raw(formData, "authHeadline", 500), current.auth.headline),
    body: withFallback(raw(formData, "authBody", 1400), current.auth.body),
    mathSample: withFallback(raw(formData, "authMath", 2000), current.auth.mathSample),
    stats: statRows(current.auth.stats, formData),
    login: {
      title: withFallback(raw(formData, "loginTitle", 120), current.auth.login.title),
      subtitle: withFallback(raw(formData, "loginSubtitle", 300), current.auth.login.subtitle),
      otpTitle: withFallback(raw(formData, "otpTitle", 120), current.auth.login.otpTitle),
      otpSubtitle: withFallback(raw(formData, "otpSubtitle", 300), current.auth.login.otpSubtitle),
    },
    signup: {
      title: withFallback(raw(formData, "signupTitle", 120), current.auth.signup.title),
      subtitle: withFallback(raw(formData, "signupSubtitle", 300), current.auth.signup.subtitle),
      trialNote: withFallback(raw(formData, "trialNote", 300), current.auth.signup.trialNote),
      legal: withFallback(raw(formData, "signupLegal", 500), current.auth.signup.legal),
    },
    forgot: {
      title: withFallback(raw(formData, "forgotTitle", 120), current.auth.forgot.title),
      subtitle: withFallback(raw(formData, "forgotSubtitle", 300), current.auth.forgot.subtitle),
    },
    reset: {
      title: withFallback(raw(formData, "resetTitle", 120), current.auth.reset.title),
      subtitle: withFallback(raw(formData, "resetSubtitle", 300), current.auth.reset.subtitle),
      expiredTitle: withFallback(raw(formData, "resetExpiredTitle", 120), current.auth.reset.expiredTitle),
      expiredBody: withFallback(raw(formData, "resetExpiredBody", 400), current.auth.reset.expiredBody),
    },
    inviteFooter: withFallback(raw(formData, "inviteFooter", 300), current.auth.inviteFooter),
  };
}

function parseOnboarding(current: FrontendContent, formData: FormData): FrontendContent["onboarding"] {
  return {
    ...current.onboarding,
    title: withFallback(raw(formData, "onboardingTitle", 200), current.onboarding.title),
    greeting: withFallback(raw(formData, "onboardingGreeting", 500), current.onboarding.greeting),
    inviteHint: withFallback(raw(formData, "onboardingInviteHint", 500), current.onboarding.inviteHint),
    schoolLabel: withFallback(raw(formData, "schoolLabel", 80), current.onboarding.schoolLabel),
    teacherLabel: withFallback(raw(formData, "teacherLabel", 80), current.onboarding.teacherLabel),
    crecheLabel: withFallback(raw(formData, "crecheLabel", 80), current.onboarding.crecheLabel),
    crecheDescription: withFallback(raw(formData, "crecheDescription", 120), current.onboarding.crecheDescription),
    submitLabel: withFallback(raw(formData, "onboardingSubmit", 120), current.onboarding.submitLabel),
  };
}

export async function saveFrontendContentAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.frontend.manage");
  const section = sectionFromForm(formData);
  const current = await getStoredFrontendContent();

  const parsedSection =
    section === "site"
      ? parseSite(current, formData)
      : section === "brand"
        ? parseBrand(current, formData)
        : section === "home"
          ? parseHome(current, formData)
          : section === "auth"
            ? parseAuth(current, formData)
            : parseOnboarding(current, formData);

  const next: FrontendContent = { ...current, [section]: parsedSection };
  const validated = FRONTEND_CONTENT_SCHEMA.safeParse(next);
  if (!validated.success) {
    redirect(
      `/admin/frontend?tab=${section}&error=${encodeURIComponent("Some frontend fields could not be saved")}`
    );
  }

  const value = JSON.stringify(validated.data);
  await db.platformSetting.upsert({
    where: { key: FRONTEND_CONTENT_KEY },
    create: { key: FRONTEND_CONTENT_KEY, value },
    update: { value },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.frontend.updated",
    target: section,
    meta: { section },
  });

  revalidatePath("/", "layout");
  revalidatePath("/admin/frontend");
  redirect(`/admin/frontend?tab=${section}&saved=${encodeURIComponent("Frontend settings saved")}`);
}
