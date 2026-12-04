import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Inbox,
  KeyRound,
  Mail,
  Palette,
  ShieldCheck,
  Sparkles,
  Star,
  UserCog,
  Trash2,
  UserPlus,
  Users,
  Video,
  Zap,
} from "lucide-react";
import { db } from "@/lib/db";
import { canAdmin, canTeach, requireTenant, ROLE_LABELS, type Role } from "@/lib/tenant";
import {
  changeRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInviteAction,
  testWorkspaceEmailAction,
  updateAcademicTermsAction,
  updateWorkspaceAction,
  updateWorkspaceEmailAction,
} from "@/lib/actions/tenant";
import {
  deleteAiProviderAction,
  setDefaultAiProviderAction,
  testAiProviderAction,
} from "@/lib/actions/ai";
import {
  saveMeetingIntegrationAction,
  testMeetingIntegrationAction,
} from "@/lib/actions/meetings";
import { providerLabel } from "@/lib/ai/catalog";
import { hasDedicatedAiSecret } from "@/lib/ai/crypto";
import { listEnvProviders } from "@/lib/ai/providers";
import { AiProviderForm } from "@/components/ai/AiProviderForm";
import { Avatar, Badge, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { WorkspaceLogo } from "@/components/WorkspaceLogo";
import { WorkspaceLogoUpload } from "@/components/WorkspaceLogoUpload";
import { getPlanState } from "@/lib/usage";
import { isSmtpConfiguredAsync } from "@/lib/email";
import { parseWorkspaceSmtp } from "@/lib/tenant-settings";
import { parseAcademicTerms } from "@/lib/terms";
import { CURRENCIES, CURRENCY_LABELS, currencyFor } from "@/lib/plans";
import { formatDate, timeAgo } from "@/lib/utils";
import type { MeetingIntegration } from "@prisma/client";
import { MEETING_PROVIDERS, type MeetingProvider } from "@/lib/meeting-integrations";

export const metadata = { title: "Settings" };

function MeetingIntegrationCard({
  provider,
  label,
  integration,
}: {
  provider: MeetingProvider;
  label: string;
  integration: MeetingIntegration | null;
}) {
  const isTeams = provider === "TEAMS";
  return (
    <div className="card-pad">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Video className="size-4 text-slate-400" /> {label}
          </h2>
          <p className="mt-1 max-w-xl text-[11px] leading-5 text-slate-500">
            {isTeams
              ? "Register an Entra app with OnlineMeetings.ReadWrite.All, grant admin consent, and create an application access policy for the organiser."
              : "Create a Zoom Server-to-Server OAuth app with meeting write scopes. Use “me” as the host user for the account owner."}
          </p>
        </div>
        <Badge tone={integration?.enabled ? "green" : "slate"}>
          {integration?.enabled ? "Enabled" : "Not enabled"}
        </Badge>
      </div>

      <form
        action={saveMeetingIntegrationAction}
        className="mt-5 grid gap-4 sm:grid-cols-2"
      >
        <input type="hidden" name="provider" value={provider} />
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={integration?.enabled ?? false}
            className="size-4 rounded border-slate-300 accent-brand-600"
          />
          Allow this workspace to create {label} meetings
        </label>

        <div>
          <label className="label" htmlFor={`${provider}-account`}>
            {isTeams ? "Directory (tenant) ID" : "Zoom account ID"}
          </label>
          <input
            id={`${provider}-account`}
            name="accountId"
            defaultValue={integration?.accountId ?? ""}
            placeholder={isTeams ? "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" : "ABcdEFghIJklMNopQrStUv"}
            className="input"
            autoComplete="off"
          />
        </div>
        <div>
          <label className="label" htmlFor={`${provider}-client`}>
            {isTeams ? "Application (client) ID" : "Zoom client ID"}
          </label>
          <input
            id={`${provider}-client`}
            name="clientId"
            defaultValue={integration?.clientId ?? ""}
            className="input"
            autoComplete="off"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${provider}-secret`}>
            {isTeams ? "Client secret" : "Zoom client secret"}
          </label>
          <input
            id={`${provider}-secret`}
            name="clientSecret"
            type="password"
            placeholder={
              integration?.clientSecretHint
                ? `Stored: ${integration.clientSecretHint}`
                : "Leave blank to keep current"
            }
            className="input"
            autoComplete="new-password"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${provider}-user`}>
            {isTeams ? "Organiser user object ID or UPN" : "Host user ID"}
          </label>
          <input
            id={`${provider}-user`}
            name="userId"
            defaultValue={integration?.userId ?? ""}
            placeholder={isTeams ? "user@example.com" : "me"}
            className="input"
            autoComplete="off"
          />
          <p className="mt-1 text-[10px] text-slate-400">
            {isTeams
              ? "Meetings are created on behalf of this user. An application access policy is required."
              : "Use “me” for the account owner, or a specific Zoom user ID."}
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
          <input name="clearSecret" type="checkbox" className="size-4 accent-brand-600" />
          Clear stored secret
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:col-span-2">
          <p className="text-[10px] text-slate-400">
            Secrets are encrypted at rest and never shown again.
          </p>
          <SubmitButton className="btn-sm" pendingText="Saving…">
            Save {label} settings
          </SubmitButton>
        </div>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
        <div className="text-[10px] text-slate-500">
          {integration?.lastError ? (
            <span className="text-rose-600">{integration.lastError}</span>
          ) : integration?.lastCheckedAt ? (
            `Last verified ${timeAgo(integration.lastCheckedAt)}`
          ) : (
            "Not tested yet"
          )}
        </div>
        <form action={testMeetingIntegrationAction}>
          <input type="hidden" name="provider" value={provider} />
          <SubmitButton variant="secondary" className="btn-sm" pendingText="Testing…">
            Test connection
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    saved?: string;
    error?: string;
    invited?: string;
    removed?: string;
    tested?: string;
    emailTested?: string;
    meetingTested?: string;
    providerRemoved?: string;
  }>;
}) {
  const sp = await searchParams;
  const ctx = await requireTenant();
  const admin = canAdmin(ctx.role);
  const teacher = canTeach(ctx.role);
  const adminTabs = ["staff", "members", "inbox", "email", "ai", "meetings"];
  const tab = adminTabs.includes(sp.tab ?? "") ? (sp.tab as string) : "workspace";
  const workspaceSmtp = parseWorkspaceSmtp(ctx.tenant.settings);
  const academicTerms = parseAcademicTerms(ctx.tenant.settings);
  const platformSmtpReady = await isSmtpConfiguredAsync();
  if (tab !== "workspace" && !admin) {
    // Students and teachers can still see the workspace tab.
    return (
      <div>
        <PageHeader title="Settings" subtitle="Your workspace and account details." />
        <div className="card-pad max-w-2xl">
          <h2 className="text-sm font-bold text-slate-900">{ctx.tenant.name}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {ctx.tenant.headline ?? ctx.tenant.about ?? "No workspace description yet."}
          </p>
          <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-slate-400">Your role</dt>
              <dd className="font-semibold text-slate-800">{ROLE_LABELS[ctx.role]}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Email</dt>
              <dd className="font-semibold text-slate-800">{ctx.user.email}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Workspace type</dt>
              <dd className="font-semibold text-slate-800">
                {ctx.tenant.kind === "TEACHER" ? "Independent teacher" : ctx.tenant.kind === "CRECHE" ? "Creche" : "School"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Website</dt>
              <dd className="font-semibold text-slate-800">{ctx.tenant.website ?? "—"}</dd>
            </div>
          </dl>
          <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-[11px] text-slate-500">
            Ask a workspace admin if you need changes to branding, members or billing.
          </p>
        </div>
      </div>
    );
  }

  const [memberships, invitations, outbox, planState, aiConfigs, meetingIntegrations] = await Promise.all([
    db.membership.findMany({
      where: { tenantId: ctx.tenant.id },
      include: { user: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    db.invitation.findMany({
      where: { tenantId: ctx.tenant.id, acceptedAt: null },
      orderBy: { createdAt: "desc" },
    }),
    admin
      ? db.emailMessage.findMany({
          where: { tenantId: ctx.tenant.id },
          orderBy: { createdAt: "desc" },
          take: 25,
        })
      : Promise.resolve([]),
    getPlanState(ctx.tenant.id),
    admin
      ? db.aiProviderConfig.findMany({
          where: { tenantId: ctx.tenant.id },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        })
      : Promise.resolve([]),
    admin
      ? db.meetingIntegration.findMany({
          where: { tenantId: ctx.tenant.id },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
  ]);
  const envProviders = admin ? listEnvProviders() : [];
  const configuredEnv = envProviders.filter((provider) => provider.configured);

  const courses = await db.course.findMany({
    where: { tenantId: ctx.tenant.id },
    select: { id: true, title: true },
    orderBy: { title: "asc" },
  });

  const banner = sp.error
    ? { tone: "error" as const, message: sp.error }
    : sp.invited
      ? { tone: "ok" as const, message: `Invitation sent to ${sp.invited}. Check the email outbox for the join link.` }
      : sp.removed
        ? { tone: "ok" as const, message: "Member removed from this workspace." }
        : sp.emailTested
          ? { tone: "ok" as const, message: "Test email sent. Check your inbox or the email outbox." }
          : sp.meetingTested
            ? { tone: "ok" as const, message: sp.meetingTested }
            : sp.tested
              ? { tone: "ok" as const, message: "Connection successful — the model replied. Run a benchmark to see its analysis." }
          : sp.providerRemoved
            ? { tone: "ok" as const, message: "AI model removed from this workspace." }
            : sp.saved
              ? { tone: "ok" as const, message: "Changes saved." }
              : null;

  return (
    <div>
      <PageHeader
        eyebrow={`${ctx.tenant.name} · ${ROLE_LABELS[ctx.role]}`}
        title="Settings"
        subtitle="Brand the workspace, manage people and inspect outbound email."
        actions={
          <Link href="/dashboard/billing" className="btn-secondary btn-sm">
            <CreditCard className="size-3.5" /> Billing
          </Link>
        }
      />

      {banner && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {banner.message}
        </div>
      )}

      <Tabs
        current={`/dashboard/settings${tab === "workspace" ? "" : `?tab=${tab}`}`}
        items={[
          { href: "/dashboard/settings", label: "Workspace" },
          ...(admin
            ? [
                {
                  href: "/dashboard/settings?tab=staff",
                  label: "Staff",
                  count: memberships.filter((m) =>
                    ["OWNER", "ADMIN", "TEACHER", "MODERATOR"].includes(m.role)
                  ).length,
                },
                {
                  href: "/dashboard/settings?tab=members",
                  label: "Members",
                  count: memberships.length,
                },
                {
                  href: "/dashboard/settings?tab=inbox",
                  label: "Email outbox",
                  count: outbox.length,
                },
                {
                  href: "/dashboard/settings?tab=email",
                  label: "Email delivery",
                },
                {
                  href: "/dashboard/settings?tab=ai",
                  label: "AI models",
                  count: aiConfigs.length,
                },
                {
                  href: "/dashboard/settings?tab=meetings",
                  label: "Meetings",
                  count: meetingIntegrations.filter((integration) => integration.enabled).length,
                },
              ]
            : []),
        ]}
      />

      {tab === "workspace" && (
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <form action={updateWorkspaceAction} className="card-pad grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 className="size-4 text-slate-400" /> Workspace identity
              </h2>
              <p className="mt-1 text-[11px] text-slate-500">
                This is what learners see across the dashboard and sign-in pages.
              </p>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="ws-name">
                Workspace name
              </label>
              <input
                id="ws-name"
                name="name"
                defaultValue={ctx.tenant.name}
                required
                className="input"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="ws-headline">
                Headline
              </label>
              <input
                id="ws-headline"
                name="headline"
                defaultValue={ctx.tenant.headline ?? ""}
                placeholder="Where curious minds do real mathematics."
                className="input"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="ws-about">
                About
              </label>
              <textarea
                id="ws-about"
                name="about"
                defaultValue={ctx.tenant.about ?? ""}
                rows={4}
                placeholder="A short description of your school or studio."
                className="textarea"
              />
            </div>
            <div>
              <label className="label" htmlFor="ws-website">
                Website
              </label>
              <input
                id="ws-website"
                name="website"
                type="url"
                defaultValue={ctx.tenant.website ?? ""}
                placeholder="https://"
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="ws-color">
                Brand colour
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="ws-color"
                  name="brandColor"
                  type="color"
                  defaultValue={ctx.tenant.brandColor}
                  className="h-10 w-16 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                />
                <span className="font-mono text-xs text-slate-500">{ctx.tenant.brandColor}</span>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="ws-currency">
                Workspace currency
              </label>
              <select
                id="ws-currency"
                name="currency"
                defaultValue={currencyFor(ctx.tenant.currency)}
                className="select"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code} · {CURRENCY_LABELS[code]}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-400">
                Applied to plan prices, course budgets and expenses across this workspace.
              </p>
            </div>
            <div className="sm:col-span-2 flex items-center justify-between border-t border-slate-100 pt-4">
              <p className="text-[10px] text-slate-400">
                Upload a logo in the branding panel — it applies across the workspace immediately.
              </p>
              <SubmitButton pendingText="Saving…">Save workspace</SubmitButton>
            </div>
          </form>

          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-5 text-white">
              <div
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  background: `radial-gradient(circle at 85% 5%, ${ctx.tenant.brandColor}, transparent 50%)`,
                }}
              />
              <div className="relative">
                <div className="flex items-center gap-2.5">
                  <WorkspaceLogo
                    tenant={{
                      id: ctx.tenant.id,
                      name: ctx.tenant.name,
                      logoUrl: ctx.tenant.logoUrl,
                      brandColor: ctx.tenant.brandColor,
                      updatedAt: ctx.tenant.logoUpdatedAt?.toISOString() ?? null,
                    }}
                    className="border border-white/20"
                  />
                  <div>
                    <p className="text-sm font-bold">{ctx.tenant.name}</p>
                    <p className="text-[10px] text-slate-300">
                      {ctx.tenant.kind === "TEACHER" ? "Teacher workspace" : ctx.tenant.kind === "CRECHE" ? "Creche workspace" : "School workspace"}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-300">
                  {ctx.tenant.headline ?? "Add a headline to greet your learners."}
                </p>
              </div>
            </div>

            {admin && (
              <WorkspaceLogoUpload
                key={`logo-${ctx.tenant.id}-${ctx.tenant.logoUrl ?? "none"}-${ctx.tenant.logoUpdatedAt?.toISOString() ?? "v0"}`}
                tenant={{
                  id: ctx.tenant.id,
                  name: ctx.tenant.name,
                  logoUrl: ctx.tenant.logoUrl,
                  brandColor: ctx.tenant.brandColor,
                  updatedAt: ctx.tenant.logoUpdatedAt?.toISOString() ?? null,
                }}
              />
            )}

            <div className="card p-5">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Palette className="size-3.5 text-slate-400" /> Plan & usage
              </h3>
              <p className="mt-1 text-[11px] text-slate-500">
                {planState.plan.name} plan ·{" "}
                {planState.seatLimit === null
                  ? "unlimited learners"
                  : `${planState.usage.students}/${planState.seatLimit} seats`}
              </p>
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-600"
                    style={{
                      width: `${
                        planState.seatLimit === null
                          ? 8
                          : Math.min(100, Math.round((planState.usage.students / planState.seatLimit) * 100))
                      }%`,
                    }}
                  />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 py-2">
                  <p className="text-sm font-bold text-slate-900">{planState.usage.courses}</p>
                  <p className="text-[9px] uppercase text-slate-400">courses</p>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <p className="text-sm font-bold text-slate-900">{planState.usage.assessments}</p>
                  <p className="text-[9px] uppercase text-slate-400">assessments</p>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <p className="text-sm font-bold text-slate-900">{planState.usage.submissions}</p>
                  <p className="text-[9px] uppercase text-slate-400">submissions</p>
                </div>
              </div>
              <Link href="/dashboard/billing" className="btn-primary btn-sm mt-4 w-full">
                <CreditCard className="size-3.5" /> Manage plan
              </Link>
            </div>

            {teacher && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <ShieldCheck className="size-3.5 text-slate-400" /> Roles
                </h3>
                <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600">
                  <li><b>Owner</b> — billing, branding, every course and member.</li>
                  <li><b>Admin</b> — manage members, courses and settings.</li>
                  <li><b>Teacher</b> — build courses, assessments and grade.</li>
                  <li><b>Moderator</b> — review and finalize submitted work.</li>
                  <li><b>Student</b> — learn and submit assessments.</li>
                </ul>
              </div>
            )}
          </div>

          {admin && (
          <form
            action={updateAcademicTermsAction}
            className="card-pad grid gap-4 lg:col-span-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CalendarDays className="size-4 text-slate-400" /> Academic terms
                </h2>
                <p className="mt-1 text-[11px] text-slate-500">
                  Optional. Define the terms used by reporting so you can summarise performance for a
                  specific term while keeping all-time reporting available.
                </p>
              </div>
              <Badge tone="slate">{academicTerms.length} configured</Badge>
            </div>

            <div className="grid gap-3">
              <div className="hidden gap-3 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:grid sm:grid-cols-[1.4fr_1fr_1fr]">
                <span>Term name</span>
                <span>Start date</span>
                <span>End date</span>
              </div>
              {[...academicTerms, ...Array.from({ length: 2 }, () => null)].map((term, index) => (
                <div
                  key={term?.id ?? `new-${index}`}
                  className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <input type="hidden" name="termId" value={term?.id ?? ""} />
                  <input
                    name="termName"
                    defaultValue={term?.name ?? ""}
                    placeholder={term ? "Term name" : "Add another term…"}
                    maxLength={60}
                    aria-label={`Term ${index + 1} name`}
                    className="input"
                  />
                  <input
                    name="termStart"
                    type="date"
                    defaultValue={term?.start ?? ""}
                    aria-label={`Term ${index + 1} start date`}
                    className="input"
                  />
                  <input
                    name="termEnd"
                    type="date"
                    defaultValue={term?.end ?? ""}
                    aria-label={`Term ${index + 1} end date`}
                    className="input"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-[10px] text-slate-400">
                Clear every field in a row to remove that term. Reporting falls back to calendar
                quarters until terms are saved.
              </p>
              <SubmitButton pendingText="Saving…">Save terms</SubmitButton>
            </div>
          </form>
          )}
        </div>
      )}

      {tab === "email" && admin && (
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <form action={updateWorkspaceEmailAction} className="card-pad grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Mail className="size-4 text-slate-400" /> Workspace email delivery
              </h2>
              <p className="mt-1 text-[11px] text-slate-500">
                Leave a field blank to inherit the platform default. Set a host to use a
                completely custom SMTP server for this workspace.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="label" htmlFor="smtp-from">From address</label>
              <input
                id="smtp-from"
                name="smtpFrom"
                defaultValue={workspaceSmtp?.from ?? ""}
                placeholder="Nkanyezi LMS <no-reply@example.com>"
                className="input"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Shown as the sender on every workspace email.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="label" htmlFor="smtp-reply-to">Reply-to</label>
              <input
                id="smtp-reply-to"
                name="smtpReplyTo"
                defaultValue={workspaceSmtp?.replyTo ?? ""}
                placeholder="support@example.com"
                className="input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="label" htmlFor="smtp-host">SMTP host</label>
              <input
                id="smtp-host"
                name="smtpHost"
                defaultValue={workspaceSmtp?.host ?? ""}
                placeholder="smtp.example.com"
                className="input"
              />
            </div>

            <div>
              <label className="label" htmlFor="smtp-port">Port</label>
              <input
                id="smtp-port"
                name="smtpPort"
                type="number"
                min={1}
                max={65535}
                defaultValue={workspaceSmtp?.port ?? ""}
                placeholder="587"
                className="input"
              />
            </div>
            <div className="flex items-end pb-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  name="smtpSecure"
                  type="checkbox"
                  defaultChecked={workspaceSmtp?.secure ?? false}
                  className="size-4 rounded border-slate-300 accent-brand-600"
                />
                Use TLS (port 465)
              </label>
            </div>

            <div>
              <label className="label" htmlFor="smtp-user">SMTP username</label>
              <input
                id="smtp-user"
                name="smtpUser"
                defaultValue={workspaceSmtp?.user ?? ""}
                autoComplete="off"
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="smtp-pass">SMTP password</label>
              <input
                id="smtp-pass"
                name="smtpPass"
                type="password"
                placeholder="Leave blank to keep current"
                autoComplete="new-password"
                className="input"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
              <input
                name="clearSmtp"
                type="checkbox"
                className="size-4 rounded border-slate-300 accent-brand-600"
              />
              Remove custom settings and use platform defaults
            </label>

            <div className="sm:col-span-2 flex items-center justify-between border-t border-slate-100 pt-4">
              <p className="text-[10px] text-slate-400">
                Passwords are encrypted at rest and are never shown again.
              </p>
              <SubmitButton pendingText="Saving…">Save email settings</SubmitButton>
            </div>
          </form>

          <div className="space-y-4">
            <div className="card-pad">
              <h3 className="text-xs font-bold text-slate-900">Active delivery</h3>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-400">Mode</dt>
                  <dd className="font-semibold text-slate-800">
                    {workspaceSmtp
                      ? "Workspace custom"
                      : platformSmtpReady
                        ? "Platform default"
                        : "In-app outbox"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-400">Host</dt>
                  <dd className="truncate font-mono text-slate-800">
                    {workspaceSmtp?.host ?? (platformSmtpReady ? "Platform default" : "—")}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-400">From</dt>
                  <dd className="truncate font-semibold text-slate-800">
                    {workspaceSmtp?.from ?? (platformSmtpReady ? "Platform default" : "—")}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-400">Reply-to</dt>
                  <dd className="truncate font-mono text-slate-800">{workspaceSmtp?.replyTo ?? "—"}</dd>
                </div>
              </dl>
            </div>

            <form action={testWorkspaceEmailAction}>
              <div className="card-pad">
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Sparkles className="size-3.5 text-slate-400" /> Send a test
                </h3>
                <p className="mt-2 text-[11px] text-slate-500">
                  Sends to {ctx.user.email} using the same settings as notifications and OTP codes.
                </p>
                <SubmitButton variant="secondary" className="btn-sm mt-3" pendingText="Sending…">
                  Send test email
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === "meetings" && admin && (
        <div className="space-y-5">
          <div className="card-pad flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Video className="size-4 text-slate-400" /> Meeting integrations
              </h2>
              <p className="mt-1 max-w-2xl text-[11px] leading-5 text-slate-500">
                Add the API keys and secrets for Zoom and Microsoft Teams here. Credentials stay
                inside this workspace and are encrypted at rest. Once enabled, teachers can create
                real meetings from the workspace Meetings page.
              </p>
            </div>
            <Link href="/dashboard/meetings" className="btn-secondary btn-sm">
              Open Meetings <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            {MEETING_PROVIDERS.map((provider) => (
              <MeetingIntegrationCard
                key={provider.id}
                provider={provider.id}
                label={provider.label}
                integration={
                  meetingIntegrations.find((row) => row.provider === provider.id) ?? null
                }
              />
            ))}
          </div>
        </div>
      )}

      {tab === "staff" && admin && (
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="table-wrap">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <h2 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <UserCog className="size-3.5 text-slate-400" /> Workspace staff
              </h2>
              <div className="flex items-center gap-2">
                <Link href="/dashboard/staff" className="btn-secondary btn-sm">
                  <UserCog className="size-3.5" /> Full directory
                </Link>
                <Link href="/dashboard/moderation" className="btn-secondary btn-sm">
                  <ShieldCheck className="size-3.5" /> Open moderation
                </Link>
              </div>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {memberships
                  .filter((m) => ["OWNER", "ADMIN", "TEACHER", "MODERATOR"].includes(m.role))
                  .map((membership) => {
                    const protectedRow =
                      membership.role === "OWNER" || membership.userId === ctx.user.id;
                    return (
                      <tr key={membership.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <Avatar name={membership.user.name} src={membership.user.avatarUrl} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {membership.user.name}
                              </p>
                              <p className="truncate text-[10px] text-slate-400">
                                {membership.user.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td>
                          {protectedRow ? (
                            <Badge tone="brand">{ROLE_LABELS[membership.role as Role]}</Badge>
                          ) : (
                            <form action={changeRoleAction} className="flex items-center gap-1">
                              <input type="hidden" name="membershipId" value={membership.id} />
                              <select
                                name="role"
                                defaultValue={membership.role}
                                className="select !w-28 !px-2 !py-1 text-[11px]"
                              >
                                <option value="MODERATOR">Moderator</option>
                                <option value="TEACHER">Teacher</option>
                                <option value="ADMIN">Admin</option>
                              </select>
                              <SubmitButton variant="ghost" className="btn-sm px-2">
                                Save
                              </SubmitButton>
                            </form>
                          )}
                        </td>
                        <td className="text-[11px] text-slate-500">{formatDate(membership.createdAt)}</td>
                        <td className="text-right">
                          {!protectedRow && (
                            <form action={removeMemberAction}>
                              <input type="hidden" name="membershipId" value={membership.id} />
                              <SubmitButton
                                variant="ghost"
                                className="btn-sm text-rose-600"
                                confirm={`Remove ${membership.user.name} from this workspace?`}
                              >
                                <Trash2 className="size-3" /> Remove
                              </SubmitButton>
                            </form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          <div className="card-pad">
            <h2 className="text-sm font-bold text-slate-900">What staff can do</h2>
            <ul className="mt-3 space-y-2 text-[11px] text-slate-600">
              <li><b>Owner / Admin</b> — manage members, branding, plans and every course.</li>
              <li><b>Teacher</b> — build courses, assessments, grade and moderate.</li>
              <li><b>Moderator</b> — review and finalize submitted tasks and exam answers.</li>
            </ul>
            <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-[10px] leading-4 text-slate-500">
              Invite or change roles on the Members tab. Moderators appear in the moderation queue
              straight away.
            </p>
            <Link href="/dashboard/settings?tab=members" className="btn-secondary btn-sm mt-3 w-full">
              Manage all members
            </Link>
          </div>
        </div>
      )}

      {tab === "members" && admin && (
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="table-wrap">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <h2 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Users className="size-3.5 text-slate-400" /> Members ({memberships.length})
              </h2>
              <span className="text-[10px] text-slate-400">Owners are protected</span>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {memberships.map((membership) => {
                  const protectedRow = membership.role === "OWNER" || membership.userId === ctx.user.id;
                  return (
                    <tr key={membership.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <Avatar name={membership.user.name} src={membership.user.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {membership.user.name}
                              {membership.userId === ctx.user.id && (
                                <span className="ml-1 text-[9px] font-normal text-slate-400">(you)</span>
                              )}
                            </p>
                            <p className="truncate text-[10px] text-slate-400">{membership.user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        {protectedRow ? (
                          <Badge tone="brand">{ROLE_LABELS[membership.role as Role]}</Badge>
                        ) : (
                          <form action={changeRoleAction} className="flex items-center gap-1">
                            <input type="hidden" name="membershipId" value={membership.id} />
                            <select
                              name="role"
                              defaultValue={membership.role}
                              className="select !w-28 !px-2 !py-1 text-[11px]"
                            >
                              <option value="STUDENT">Student</option>
                              <option value="MODERATOR">Moderator</option>
                              <option value="TEACHER">Teacher</option>
                              <option value="ADMIN">Admin</option>
                            </select>
                            <SubmitButton variant="ghost" className="btn-sm px-2">
                              Save
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                      <td>
                        <Badge tone={membership.status === "ACTIVE" ? "green" : "red"}>
                          {membership.status.toLowerCase()}
                        </Badge>
                      </td>
                      <td className="text-[11px] text-slate-500">{formatDate(membership.createdAt)}</td>
                      <td className="text-right">
                        {!protectedRow && (
                          <form action={removeMemberAction}>
                            <input type="hidden" name="membershipId" value={membership.id} />
                            <SubmitButton
                              variant="ghost"
                              className="btn-sm text-rose-600"
                              confirm={`Remove ${membership.user.name} from this workspace?`}
                            >
                              <Trash2 className="size-3" /> Remove
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-4">
            <div className="card-pad">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserPlus className="size-4 text-slate-400" /> Invite someone
              </h2>
              <form action={inviteMemberAction} className="mt-3 space-y-3">
                <div>
                  <label className="label" htmlFor="member-email">
                    Email
                  </label>
                  <input
                    id="member-email"
                    name="email"
                    type="email"
                    required
                    placeholder="colleague@school.edu"
                    className="input"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label" htmlFor="member-role">
                      Role
                    </label>
                    <select id="member-role" name="role" className="select">
                      <option value="STUDENT">Student</option>
                      <option value="MODERATOR">Moderator</option>
                      <option value="TEACHER">Teacher</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="member-course">
                      Course
                    </label>
                    <select id="member-course" name="courseId" className="select">
                      <option value="">None</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <SubmitButton className="w-full" pendingText="Sending…">
                  <Mail className="size-3.5" /> Send invitation
                </SubmitButton>
              </form>
              <p className="mt-2 text-[10px] leading-4 text-slate-400">
                Invites expire in 7 days. In development, the join link is written to the email outbox.
              </p>
            </div>

            <div className="card-pad">
              <h2 className="text-sm font-bold text-slate-900">Pending invites</h2>
              {invitations.length === 0 ? (
                <p className="mt-2 text-[11px] text-slate-400">No pending invitations.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {invitations.map((invitation) => (
                    <div key={invitation.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-slate-700">{invitation.email}</p>
                        <p className="text-[9px] text-slate-400">
                          {invitation.role.toLowerCase()} · expires {formatDate(invitation.expiresAt)}
                          {invitation.expiresAt < new Date() && " · expired"}
                        </p>
                      </div>
                      <form action={revokeInviteAction}>
                        <input type="hidden" name="invitationId" value={invitation.id} />
                        <SubmitButton variant="ghost" className="btn-sm text-rose-600">
                          Revoke
                        </SubmitButton>
                      </form>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "inbox" && admin && (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Inbox className="size-4 text-slate-400" /> Development email outbox
            </h2>
            <span className="text-[11px] text-slate-400">Most recent {outbox.length}</span>
          </div>
          {outbox.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Inbox className="size-5" />}
                title="No email yet"
                description="Invitations and password resets are recorded here in development."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {outbox.map((message) => (
                <details key={message.id} className="group px-5 py-3">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 [&::-webkit-details-marker]:hidden">
                    <Badge tone={message.kind === "INVITATION" ? "brand" : "slate"}>
                      {message.kind.toLowerCase()}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">
                      {message.subject}
                    </span>
                    <span className="text-[10px] text-slate-400">to {message.to}</span>
                    <span className="text-[10px] text-slate-400">{timeAgo(message.createdAt)}</span>
                  </summary>
                  <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-900 p-4 text-[11px] leading-5 whitespace-pre-wrap text-slate-100">
                    {message.body}
                  </pre>
                </details>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "ai" && admin && (
        <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <div className="space-y-5">
            <AiProviderForm hasConfigs={aiConfigs.length > 0} />

            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Bot className="size-4 text-brand-600" /> Saved models ({aiConfigs.length})
                </h2>
                <span className="flex items-center gap-1 text-[10px] text-slate-400">
                  <ShieldCheck className="size-3" /> Keys encrypted at rest
                </span>
              </div>
              {aiConfigs.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<Bot className="size-5" />}
                    title="No model saved yet"
                    description="Benchmarks already work with the local model. Add a hosted model above for richer explanations, or set a provider key in .env."
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {aiConfigs.map((config) => (
                    <div key={config.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-slate-900">
                              {config.label?.trim() || providerLabel(config.provider)}
                            </p>
                            {config.isDefault && (
                              <Badge tone="brand">
                                <Star className="size-2.5" /> Default
                              </Badge>
                            )}
                            {!config.enabled && <Badge tone="slate">Disabled</Badge>}
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {providerLabel(config.provider)} · {config.model}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[9px] text-slate-400">
                            {config.baseUrl ?? "No base URL"}
                          </p>
                        </div>
                        <div className="text-right text-[10px] text-slate-400">
                          <p className="font-mono">{config.apiKeyHint ?? "No saved key"}</p>
                          <p className="mt-0.5">
                            {config.lastCheckedAt
                              ? `Checked ${timeAgo(config.lastCheckedAt)}`
                              : "Not tested yet"}
                          </p>
                        </div>
                      </div>

                      {config.lastError && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[10px] leading-4 text-rose-700">
                          {config.lastError}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <form action={testAiProviderAction}>
                          <input type="hidden" name="providerId" value={config.id} />
                          <SubmitButton
                            variant="secondary"
                            className="btn-sm"
                            pendingText="Testing…"
                          >
                            <Zap className="size-3" /> Test
                          </SubmitButton>
                        </form>
                        {!config.isDefault && (
                          <form action={setDefaultAiProviderAction}>
                            <input type="hidden" name="providerId" value={config.id} />
                            <SubmitButton variant="ghost" className="btn-sm">
                              <Star className="size-3" /> Make default
                            </SubmitButton>
                          </form>
                        )}
                        <form action={deleteAiProviderAction}>
                          <input type="hidden" name="providerId" value={config.id} />
                          <SubmitButton
                            variant="ghost"
                            className="btn-sm text-rose-600"
                            confirm="Remove this model? Saved benchmarks are kept."
                          >
                            <Trash2 className="size-3" /> Remove
                          </SubmitButton>
                        </form>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ShieldCheck className="size-3.5 text-emerald-500" /> Privacy &amp; keys
              </h3>
              <ul className="mt-2.5 space-y-2 text-[11px] leading-5 text-slate-600">
                <li>
                  Keys are encrypted with AES-256-GCM before storage and never returned to the
                  browser. Only a masked hint is shown.
                </li>
                <li>
                  Hosted models receive a learner ID, first name, course titles and learning
                  signals. Email addresses and free-text notes are never sent.
                </li>
                <li>
                  The local model runs on your server with no key, no API call and no third-party
                  data sharing. It always works as a fallback.
                </li>
              </ul>
              {!hasDedicatedAiSecret() && (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-800">
                  Set <code className="font-mono font-semibold">AI_SECRET</code> in your environment
                  before production so saved keys use a dedicated encryption secret. Locally,{" "}
                  <code className="font-mono font-semibold">AUTH_SECRET</code> is used as a fallback.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <KeyRound className="size-3.5 text-slate-400" /> Environment keys
                </h3>
                <Badge tone={configuredEnv.length > 0 ? "green" : "slate"}>
                  {configuredEnv.length} configured
                </Badge>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-slate-400">
                Keys set in <code className="font-mono">.env</code> appear in the benchmark model
                menu without saving anything here.
              </p>
              <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {envProviders.map((provider) => (
                  <div
                    key={provider.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-semibold text-slate-700">
                        {provider.label}
                      </p>
                      <p className="truncate font-mono text-[9px] text-slate-400">
                        {provider.keyOptional ? "No key required" : provider.keyEnv.join(" / ")}
                      </p>
                    </div>
                    {provider.configured ? (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    ) : (
                      <span className="shrink-0 text-[9px] text-slate-300">Not set</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-5 text-white">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_0%,#6366f1,transparent_55%)] opacity-50" />
              <div className="relative">
                <h3 className="flex items-center gap-2 text-xs font-bold">
                  <Sparkles className="size-3.5 text-brand-300" /> Run a benchmark
                </h3>
                <p className="mt-1.5 text-[11px] leading-5 text-slate-300">
                  Once a model is saved or an environment key is present, open Success insights and
                  pick it in the model menu. Failures fall back to the local model automatically.
                </p>
                <Link
                  href="/dashboard/insights"
                  className="mt-3 inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/20"
                >
                  Open insights <ArrowRight className="size-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
