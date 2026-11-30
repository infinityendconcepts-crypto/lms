import { Mail, Megaphone, Send, ServerCog, ShieldCheck } from "lucide-react";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, PageHeader, PanelHeader, Tabs } from "@/components/ui";
import { saveSystemRibbonAction } from "@/lib/actions/admin";
import {
  savePlatformSmtpAction,
  sendPlatformTestEmailAction,
} from "@/lib/actions/platform-settings";
import { isSmtpConfigured } from "@/lib/email";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getStoredPlatformSmtp, isPlatformSmtpConfigured } from "@/lib/platform-smtp";
import { getSystemRibbon } from "@/lib/system-ribbon";

export const metadata = { title: "Settings · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["smtp", "ribbon"] as const;
type Tab = (typeof TABS)[number];

function tabHref(tab: Tab, notice: { saved?: string; error?: string }) {
  const params = new URLSearchParams({ tab });
  if (notice.saved) params.set("saved", notice.saved);
  if (notice.error) params.set("error", notice.error);
  return `/admin/settings?${params.toString()}`;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  await requirePlatformAdmin("platform.settings.manage");
  const notice = { saved: sp.saved, error: sp.error };
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "smtp";
  const [settings, platformReady, systemRibbon] = await Promise.all([
    getStoredPlatformSmtp(),
    isPlatformSmtpConfigured(),
    getSystemRibbon(),
  ]);
  const envReady = !platformReady && isSmtpConfigured();

  const delivery = platformReady
    ? { label: "Platform SMTP", tone: "green" as const }
    : envReady
      ? { label: "Environment SMTP", tone: "amber" as const }
      : { label: "In-app outbox", tone: "slate" as const };

  const ribbonTone =
    systemRibbon.tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : systemRibbon.tone === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : "border-brand-200 bg-brand-50 text-brand-800";

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <PageHeader
        eyebrow="Platform admin"
        title="Settings"
        subtitle="Platform-wide delivery and announcement settings. Workspaces can still override these with their own SMTP details."
        actions={<Badge tone={delivery.tone}>{delivery.label}</Badge>}
      />

      <div className="mt-6">
        <Tabs
          items={[
            { href: tabHref("smtp", notice), label: "SMTP delivery" },
            { href: tabHref("ribbon", notice), label: "System ribbon" },
          ]}
          current={tabHref(tab, notice)}
        />
      </div>

      {tab === "smtp" && (
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <form action={savePlatformSmtpAction} className="card overflow-hidden">
            <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
                <ServerCog className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">SMTP delivery</h2>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                  Saved here becomes the default for every workspace. Passwords are encrypted with
                  the platform secret and are never shown again.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={settings.enabled}
                  className="size-3.5"
                />
                Use these settings for platform email
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="smtp-host">
                    SMTP host
                  </label>
                  <input
                    id="smtp-host"
                    name="host"
                    className="input"
                    defaultValue={settings.host}
                    placeholder="smtp.example.com"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="smtp-port">
                    Port
                  </label>
                  <input
                    id="smtp-port"
                    name="port"
                    type="number"
                    min={1}
                    max={65535}
                    className="input"
                    defaultValue={settings.port}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="smtp-user">
                    Username
                  </label>
                  <input
                    id="smtp-user"
                    name="user"
                    className="input"
                    defaultValue={settings.user}
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="smtp-pass">
                    Password
                  </label>
                  <input
                    id="smtp-pass"
                    name="pass"
                    type="password"
                    className="input"
                    placeholder={settings.passHint ? `Stored: ${settings.passHint}` : "Leave blank to keep current"}
                    autoComplete="new-password"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="smtp-from">
                    From address
                  </label>
                  <input
                    id="smtp-from"
                    name="from"
                    type="email"
                    className="input"
                    defaultValue={settings.from}
                    placeholder="no-reply@example.com"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="smtp-reply-to">
                    Reply-to
                  </label>
                  <input
                    id="smtp-reply-to"
                    name="replyTo"
                    type="email"
                    className="input"
                    defaultValue={settings.replyTo}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                    <input
                      type="checkbox"
                      name="secure"
                      defaultChecked={settings.secure}
                      className="size-3.5"
                    />
                    Use TLS (usually port 465)
                  </label>
                  <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                    <input type="checkbox" name="clearPass" className="size-3.5" />
                    Clear stored password
                  </label>
                </div>
                <SubmitButton pendingText="Saving settings…">Save SMTP settings</SubmitButton>
              </div>
            </div>
          </form>

          <div className="space-y-4">
            <section className="card overflow-hidden">
              <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <ShieldCheck className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">How delivery works</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Every message is copied to the in-app outbox first. A workspace SMTP override
                    wins over these platform defaults; environment variables are the fallback when
                    nothing is saved here.
                  </p>
                </div>
              </div>
              <ul className="space-y-2 p-5 text-[11px] leading-5 text-slate-600">
                <li>1. Workspace custom SMTP, when configured in workspace settings.</li>
                <li>2. Platform SMTP saved on this page.</li>
                <li>3. SMTP_HOST / SMTP_* environment variables.</li>
                <li>4. In-app outbox for local and demo use.</li>
              </ul>
            </section>

            <form action={sendPlatformTestEmailAction} className="card overflow-hidden">
              <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                  <Mail className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Send a test email</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Sends to your account address using the current platform transport.
                  </p>
                </div>
              </div>
              <div className="p-5">
                <SubmitButton variant="secondary" pendingText="Sending…">
                  <Send className="inline size-3.5" /> Send test email
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === "ribbon" && (
        <div className="card overflow-hidden">
          <PanelHeader
            icon={<Megaphone className="size-4" />}
            title="System update ribbon"
            description="Announce maintenance or important updates across the app and marketing site."
          />
          <div className="space-y-4 p-4">
            {systemRibbon.enabled && systemRibbon.message && (
              <div className={`rounded-lg border px-3 py-2 text-xs font-medium ${ribbonTone}`}>
                Preview: {systemRibbon.message}
                {systemRibbon.linkLabel ? ` — ${systemRibbon.linkLabel}` : ""}
              </div>
            )}
            <form action={saveSystemRibbonAction} className="space-y-4">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={systemRibbon.enabled}
                  className="size-4 rounded border-slate-300"
                />
                Show ribbon on top for system updates
              </label>
              <div>
                <label className="label" htmlFor="ribbon-message">Message</label>
                <textarea
                  id="ribbon-message"
                  name="message"
                  rows={3}
                  defaultValue={systemRibbon.message}
                  placeholder="e.g. Scheduled maintenance tonight 22:00–23:00 UTC. Some features may be briefly unavailable."
                  className="textarea"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Displayed at the top of the app when enabled. Leave empty or uncheck to hide.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor="ribbon-tone">Style</label>
                  <select id="ribbon-tone" name="tone" defaultValue={systemRibbon.tone} className="select">
                    <option value="info">Info (brand)</option>
                    <option value="warning">Warning</option>
                    <option value="success">Success</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="ribbon-link-label">Link label (optional)</label>
                  <input
                    id="ribbon-link-label"
                    name="linkLabel"
                    defaultValue={systemRibbon.linkLabel ?? ""}
                    placeholder="Learn more"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="ribbon-link-href">Link URL (optional)</label>
                  <input
                    id="ribbon-link-href"
                    name="linkHref"
                    defaultValue={systemRibbon.linkHref ?? ""}
                    placeholder="/dashboard/notifications or https://…"
                    className="input"
                  />
                </div>
              </div>
              <SubmitButton pendingText="Saving ribbon…">Save system ribbon</SubmitButton>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
