import type { ReactNode } from "react";
import {
  Glasses,
  GraduationCap,
  LayoutTemplate,
  Megaphone,
  Palette,
  ShieldCheck,
  Type,
} from "lucide-react";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, PageHeader, PanelHeader, Tabs } from "@/components/ui";
import { saveFrontendContentAction } from "@/lib/actions/frontend-content";
import {
  FEATURE_ICON_KEYS,
  FEATURE_ICON_LABELS,
  HERO_IMAGES,
  type FeatureIconKey,
} from "@/lib/frontend-assets";
import { getFrontendContent } from "@/lib/frontend-content";
import { requirePlatformAdmin } from "@/lib/platform-access";

export const metadata = { title: "Frontend · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["site", "brand", "home", "auth", "onboarding"] as const;
type Tab = (typeof TABS)[number];

function tabHref(tab: Tab, notice: { saved?: string; error?: string }) {
  const params = new URLSearchParams({ tab });
  if (notice.saved) params.set("saved", notice.saved);
  if (notice.error) params.set("error", notice.error);
  return `/admin/frontend?${params.toString()}`;
}

function Input({
  name,
  label,
  value,
  hint,
  type = "text",
  maxLength = 500,
}: {
  name: string;
  label: string;
  value: string;
  hint?: string;
  type?: string;
  maxLength?: number;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        className="input"
        defaultValue={value}
        maxLength={maxLength}
      />
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function Area({
  name,
  label,
  value,
  hint,
  rows = 3,
  maxLength = 2000,
}: {
  name: string;
  label: string;
  value: string;
  hint?: string;
  rows?: number;
  maxLength?: number;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        rows={rows}
        className="textarea"
        defaultValue={value}
        maxLength={maxLength}
      />
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function Grid({
  children,
  cols = "sm:grid-cols-2",
}: {
  children: ReactNode;
  cols?: string;
}) {
  return <div className={`grid gap-4 ${cols}`}>{children}</div>;
}

function Panel({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="card overflow-hidden">
      <PanelHeader icon={icon} title={title} description={description} />
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

function linksToLines(links: { label: string; href: string }[]) {
  return links.map((link) => `${link.label} | ${link.href}`).join("\n");
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string }>;
}) {
  await requirePlatformAdmin("platform.frontend.manage");
  const sp = await searchParams;
  const notice = { saved: sp.saved, error: sp.error };
  const tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "site";
  const content = await getFrontendContent();

  const tabs = [
    { href: tabHref("site", notice), label: "Site & SEO" },
    { href: tabHref("brand", notice), label: "Branding" },
    { href: tabHref("home", notice), label: "Homepage" },
    { href: tabHref("auth", notice), label: "Auth & onboarding" },
    { href: tabHref("onboarding", notice), label: "Onboarding" },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
      <ActionNotice saved={sp.saved} error={sp.error} />
      <PageHeader
        eyebrow="Platform admin"
        title="Frontend"
        subtitle="Edit the public site, brand palette and auth/onboarding copy. Changes apply immediately across the platform."
        actions={<Badge tone="brand">Live content</Badge>}
      />
      <div className="mt-6">
        <Tabs items={tabs} current={tabHref(tab, notice)} />
      </div>

      {tab === "site" && (
        <form action={saveFrontendContentAction} className="space-y-4">
          <input type="hidden" name="section" value="site" />
          <Panel
            icon={<Type className="size-4" />}
            title="Identity"
            description="Product name, footer copy and legal destinations used across public pages."
          >
            <Grid>
              <Input name="productName" label="Product name" value={content.site.productName} />
              <Input name="productSuffix" label="Name accent" value={content.site.productSuffix} />
              <Input name="termsHref" label="Terms link" value={content.site.termsHref} hint="Path, #anchor or https:// URL." />
              <Input name="privacyHref" label="Privacy link" value={content.site.privacyHref} />
            </Grid>
            <Area name="tagline" label="Site tagline" value={content.site.tagline} rows={2} maxLength={500} />
            <Area name="footerCopy" label="Footer description" value={content.site.footerCopy} rows={2} maxLength={500} />
            <Input name="copyright" label="Copyright suffix" value={content.site.copyright} />
            <Grid>
              <Input name="signInLabel" label="Sign-in button" value={content.site.signInLabel} />
              <Input name="signUpLabel" label="Sign-up button" value={content.site.signUpLabel} />
            </Grid>
            <Area
              name="nav"
              label="Header links"
              value={linksToLines(content.site.nav)}
              hint="One per line: Label | /path"
              rows={6}
            />
            <Area
              name="footerLinks"
              label="Footer links"
              value={linksToLines(content.site.footerLinks)}
              hint="One per line: Label | /path"
              rows={7}
            />
          </Panel>

          <Panel
            icon={<ShieldCheck className="size-4" />}
            title="Search & SEO"
            description="Default metadata inherited by every page that does not set its own title."
          >
            <Input name="seoTitle" label="Default page title" value={content.site.seoTitle} maxLength={300} />
            <Area name="seoDescription" label="Default description" value={content.site.seoDescription} rows={3} maxLength={1000} />
            <Area
              name="seoKeywords"
              label="Keywords"
              value={content.site.seoKeywords.join("\n")}
              hint="One keyword per line."
              rows={6}
              maxLength={2400}
            />
          </Panel>

          <div className="flex justify-end">
            <SubmitButton pendingText="Saving site…">Save site & SEO</SubmitButton>
          </div>
        </form>
      )}

      {tab === "brand" && (
        <form action={saveFrontendContentAction} className="space-y-4">
          <input type="hidden" name="section" value="brand" />
          <Panel
            icon={<Palette className="size-4" />}
            title="Brand palette"
            description="Platform-wide colours. Sidebar spacing stays fixed; shades are generated from your primary and dark colours."
          >
            <Grid cols="sm:grid-cols-2 lg:grid-cols-4">
              <Input name="primary" label="Primary" value={content.brand.primary} type="color" maxLength={20} />
              <Input name="primaryDark" label="Primary dark" value={content.brand.primaryDark} type="color" maxLength={20} />
              <Input name="ink" label="Text / ink" value={content.brand.ink} type="color" maxLength={20} />
              <Input name="canvas" label="Canvas" value={content.brand.canvas} type="color" maxLength={20} />
            </Grid>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className="h-10 w-10 rounded-xl ring-2 ring-white"
                  style={{ background: content.brand.primary }}
                />
                <span
                  className="h-10 w-10 rounded-xl ring-2 ring-white"
                  style={{ background: content.brand.primaryDark }}
                />
                <span className="text-sm font-semibold text-slate-900">
                  {content.site.productName} {content.site.productSuffix}
                </span>
                <Badge tone="brand">Preview</Badge>
              </div>
              <p className="mt-3 text-[11px] leading-5 text-slate-500">
                Workspace branding still overrides these colours inside each tenant. The creche theme
                also keeps its own warm palette.
              </p>
            </div>
          </Panel>
          <div className="flex justify-end">
            <SubmitButton pendingText="Saving palette…">Save branding</SubmitButton>
          </div>
        </form>
      )}

      {tab === "home" && (
        <form action={saveFrontendContentAction} className="space-y-4">
          <input type="hidden" name="section" value="home" />
          <Panel
            icon={<LayoutTemplate className="size-4" />}
            title="Hero"
            description="Headline, calls to action and background slides on the landing page."
          >
            <Grid>
              <Input name="heroBadge" label="Badge" value={content.home.hero.badge} maxLength={160} />
              <Input name="heroTitle" label="Headline prefix" value={content.home.hero.title} maxLength={80} />
              <Input name="heroHighlight" label="Highlighted words" value={content.home.hero.highlight} maxLength={120} />
              <Input name="heroSuffix" label="Headline suffix" value={content.home.hero.suffix} maxLength={200} />
            </Grid>
            <Area name="heroCopy" label="Hero description" value={content.home.hero.copy} rows={4} maxLength={1400} />
            <Grid>
              <Input name="heroPrimaryLabel" label="Primary CTA label" value={content.home.hero.primaryLabel} />
              <Input name="heroPrimaryHref" label="Primary CTA link" value={content.home.hero.primaryHref} />
              <Input name="heroSecondaryLabel" label="Secondary CTA label" value={content.home.hero.secondaryLabel} />
              <Input name="heroSecondaryHref" label="Secondary CTA link" value={content.home.hero.secondaryHref} />
            </Grid>
            <Area
              name="trust"
              label="Trust bullets"
              value={content.home.hero.trust.join("\n")}
              hint="One per line."
              rows={3}
            />
            <Area
              name="slides"
              label="Background slides"
              value={content.home.hero.slides.join("\n")}
              hint={`Allowlisted assets: ${HERO_IMAGES.join(", ")}. One per line.`}
              rows={3}
            />
          </Panel>

          <Panel
            icon={<Glasses className="size-4" />}
            title="Marquee & story"
            description="Scrolling capability strip and the Nkanyezi story section."
          >
            <Area name="marqueeItems" label="Marquee items" value={content.home.marquee.items.join("\n")} rows={8} />
            <Input name="marqueeSpeed" label="Marquee speed" value={String(content.home.marquee.speed)} type="number" />
            <Grid>
              <Input name="introEyebrow" label="Story eyebrow" value={content.home.intro.eyebrow} />
              <Input name="introTagline" label="Story tagline" value={content.home.intro.tagline} />
            </Grid>
            <Area name="introLead" label="Story text" value={content.home.intro.lead} rows={5} maxLength={2000} />
          </Panel>

          <Panel
            icon={<LayoutTemplate className="size-4" />}
            title="Features"
            description="Feature carousel heading and cards. Empty rows are ignored; add rows by filling them in."
          >
            <Grid>
              <Input name="featuresEyebrow" label="Eyebrow" value={content.home.features.eyebrow} />
              <Input name="featuresTitle" label="Heading" value={content.home.features.title} />
            </Grid>
            <Area name="featuresBody" label="Description" value={content.home.features.body} rows={2} />
            <div className="space-y-3">
              {Array.from(
                { length: Math.max(8, content.home.features.cards.length) },
                (_, index) => content.home.features.cards[index] ?? { icon: "book" as FeatureIconKey, title: "", body: "" }
              ).map((card, index) => (
                <div key={index} className="rounded-xl border border-slate-200 p-3">
                  <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                    <div>
                      <label className="label" htmlFor={`feature-icon-${index}`}>
                        Icon {index + 1}
                      </label>
                      <select
                        id={`feature-icon-${index}`}
                        name="featureIcon"
                        className="select"
                        defaultValue={card.icon}
                      >
                        {FEATURE_ICON_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {FEATURE_ICON_LABELS[key]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Input name="featureTitle" label={`Title ${index + 1}`} value={card.title} maxLength={200} />
                  </div>
                  <div className="mt-3">
                    <Area name="featureBody" label={`Description ${index + 1}`} value={card.body} rows={2} maxLength={600} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            icon={<GraduationCap className="size-4" />}
            title="Question types & authoring"
            description="Assessment section copy and the authoring bullet list."
          >
            <Grid>
              <Input name="questionsEyebrow" label="Questions eyebrow" value={content.home.questions.eyebrow} />
              <Input name="questionsTitle" label="Questions heading" value={content.home.questions.title} />
              <Input name="questionsCtaLabel" label="Questions CTA label" value={content.home.questions.ctaLabel} />
              <Input name="questionsCtaHref" label="Questions CTA link" value={content.home.questions.ctaHref} />
            </Grid>
            <Area name="questionsBody" label="Questions description" value={content.home.questions.body} rows={2} />
            <Grid>
              <Input name="authoringEyebrow" label="Authoring eyebrow" value={content.home.authoring.eyebrow} />
              <Input name="authoringTitle" label="Authoring heading" value={content.home.authoring.title} />
            </Grid>
            <Area name="authoringBody" label="Authoring description" value={content.home.authoring.body} rows={3} />
            <div className="space-y-3">
              {Array.from(
                { length: Math.max(4, content.home.authoring.points.length) },
                (_, index) => content.home.authoring.points[index] ?? { title: "", body: "" }
              ).map((point, index) => (
                <div key={index} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
                  <Input name="pointTitle" label={`Bullet title ${index + 1}`} value={point.title} maxLength={200} />
                  <Input name="pointBody" label={`Bullet text ${index + 1}`} value={point.body} maxLength={600} />
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            icon={<ShieldCheck className="size-4" />}
            title="Tenancy & documents"
            description="Workspace isolation copy and supported document types."
          >
            <Grid>
              <Input name="tenancyEyebrow" label="Tenancy eyebrow" value={content.home.tenancy.eyebrow} />
              <Input name="tenancyTitle" label="Tenancy heading" value={content.home.tenancy.title} />
              <Input name="documentsEyebrow" label="Documents eyebrow" value={content.home.documents.eyebrow} />
              <Input name="documentsTitle" label="Documents heading" value={content.home.documents.title} />
            </Grid>
            <Area name="tenancyBody" label="Tenancy description" value={content.home.tenancy.body} rows={2} />
            <Area name="documentsBody" label="Documents description" value={content.home.documents.body} rows={2} />
            <Area name="docTypes" label="File types" value={content.home.documents.docTypes.join("\n")} rows={4} maxLength={900} />
            <Input name="documentsFootnote" label="Documents footnote" value={content.home.documents.footnote} />
          </Panel>

          <Panel
            icon={<Megaphone className="size-4" />}
            title="Pricing, demo & final CTA"
            description="Pricing introduction, demo invitation and closing call to action."
          >
            <Grid>
              <Input name="pricingEyebrow" label="Pricing eyebrow" value={content.home.pricing.eyebrow} />
              <Input name="pricingTitle" label="Pricing heading" value={content.home.pricing.title} />
              <Input name="demoEyebrow" label="Demo badge" value={content.home.demo.eyebrow} />
              <Input name="demoTitle" label="Demo heading" value={content.home.demo.title} />
            </Grid>
            <Area name="pricingBody" label="Pricing description" value={content.home.pricing.body} rows={2} />
            <Input name="pricingFootnote" label="Pricing footnote" value={content.home.pricing.footnote} maxLength={400} />
            <Area name="demoBody" label="Demo description" value={content.home.demo.body} rows={2} />
            <Input name="finalTitle" label="Final CTA heading" value={content.home.finalCta.title} maxLength={300} />
            <Area name="finalBody" label="Final CTA description" value={content.home.finalCta.body} rows={2} maxLength={1000} />
            <Grid>
              <Input name="finalPrimaryLabel" label="Final primary label" value={content.home.finalCta.primaryLabel} />
              <Input name="finalPrimaryHref" label="Final primary link" value={content.home.finalCta.primaryHref} />
              <Input name="finalSecondaryLabel" label="Final secondary label" value={content.home.finalCta.secondaryLabel} />
              <Input name="finalSecondaryHref" label="Final secondary link" value={content.home.finalCta.secondaryHref} />
            </Grid>
          </Panel>

          <div className="flex justify-end">
            <SubmitButton pendingText="Saving homepage…">Save homepage</SubmitButton>
          </div>
        </form>
      )}

      {tab === "auth" && (
        <form action={saveFrontendContentAction} className="space-y-4">
          <input type="hidden" name="section" value="auth" />
          <Panel
            icon={<ShieldCheck className="size-4" />}
            title="Auth panel"
            description="Marketing panel shown beside login, signup and password forms."
          >
            <Grid>
              <Input name="authBadge" label="Badge" value={content.auth.badge} maxLength={160} />
              <Input name="authHeadline" label="Headline" value={content.auth.headline} maxLength={500} />
            </Grid>
            <Area name="authBody" label="Description" value={content.auth.body} rows={3} maxLength={1400} />
            <Area name="authMath" label="KaTeX sample" value={content.auth.mathSample} rows={5} maxLength={2000} />
            <div className="grid gap-3 sm:grid-cols-3">
              {Array.from(
                { length: Math.max(3, content.auth.stats.length) },
                (_, index) => content.auth.stats[index] ?? { value: "", label: "" }
              ).map((stat, index) => (
                <div key={index} className="rounded-xl border border-slate-200 p-3">
                  <Input name="statValue" label={`Stat ${index + 1} value`} value={stat.value} maxLength={40} />
                  <div className="mt-2">
                    <Input name="statLabel" label={`Stat ${index + 1} label`} value={stat.label} maxLength={120} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            icon={<Type className="size-4" />}
            title="Form copy"
            description="Headings and helper text for login, signup, reset and invite pages."
          >
            <Grid>
              <Input name="loginTitle" label="Login heading" value={content.auth.login.title} />
              <Input name="loginSubtitle" label="Login subtitle" value={content.auth.login.subtitle} />
              <Input name="otpTitle" label="OTP heading" value={content.auth.login.otpTitle} />
              <Input name="otpSubtitle" label="OTP subtitle" value={content.auth.login.otpSubtitle} hint="Use {email} for the address placeholder." />
              <Input name="signupTitle" label="Signup heading" value={content.auth.signup.title} />
              <Input name="signupSubtitle" label="Signup subtitle" value={content.auth.signup.subtitle} />
              <Input name="forgotTitle" label="Forgot heading" value={content.auth.forgot.title} />
              <Input name="forgotSubtitle" label="Forgot subtitle" value={content.auth.forgot.subtitle} />
              <Input name="resetTitle" label="Reset heading" value={content.auth.reset.title} />
              <Input name="resetSubtitle" label="Reset subtitle" value={content.auth.reset.subtitle} />
              <Input name="resetExpiredTitle" label="Expired link heading" value={content.auth.reset.expiredTitle} />
              <Input name="resetExpiredBody" label="Expired link text" value={content.auth.reset.expiredBody} maxLength={400} />
            </Grid>
            <Input name="trialNote" label="Trial note suffix" value={content.auth.signup.trialNote} maxLength={300} />
            <Area name="signupLegal" label="Signup legal note" value={content.auth.signup.legal} rows={2} maxLength={500} />
            <Input name="inviteFooter" label="Invite footer note" value={content.auth.inviteFooter} maxLength={300} />
          </Panel>

          <div className="flex justify-end">
            <SubmitButton pendingText="Saving auth copy…">Save auth & onboarding copy</SubmitButton>
          </div>
        </form>
      )}

      {tab === "onboarding" && (
        <form action={saveFrontendContentAction} className="space-y-4">
          <input type="hidden" name="section" value="onboarding" />
          <Panel
            icon={<GraduationCap className="size-4" />}
            title="Workspace onboarding"
            description="Copy shown after signup while a user chooses or joins a workspace."
          >
            <Input name="onboardingTitle" label="Heading" value={content.onboarding.title} maxLength={200} />
            <Input
              name="onboardingGreeting"
              label="Greeting"
              value={content.onboarding.greeting}
              maxLength={500}
              hint="Use {firstName} for the user's first name."
            />
            <Input name="onboardingInviteHint" label="Invite hint" value={content.onboarding.inviteHint} maxLength={500} />
            <Input name="onboardingSubmit" label="Submit label" value={content.onboarding.submitLabel} />
            <Grid cols="sm:grid-cols-3">
              <Input name="schoolLabel" label="School label" value={content.onboarding.schoolLabel} />
              <Input name="teacherLabel" label="Solo teacher label" value={content.onboarding.teacherLabel} />
              <Input name="crecheLabel" label="Creche label" value={content.onboarding.crecheLabel} />
            </Grid>
            <Input name="crecheDescription" label="Creche description" value={content.onboarding.crecheDescription} />
          </Panel>
          <div className="flex justify-end">
            <SubmitButton pendingText="Saving onboarding…">Save onboarding</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
