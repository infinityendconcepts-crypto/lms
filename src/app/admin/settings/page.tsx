import { Mail, Send, ServerCog, ShieldCheck } from "lucide-react";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, PageHeader } from "@/components/ui";
import {
  savePlatformSmtpAction,
  sendPlatformTestEmailAction,
} from "@/lib/actions/platform-settings";
import { isSmtpConfigured } from "@/lib/email";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getStoredPlatformSmtp, isPlatformSmtpConfigured } from "@/lib/platform-smtp";

export const metadata = { title: "Settings · Platform admin" };
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  await requirePlatformAdmin("platform.settings.manage");
  const [settings, platformReady] = await Promise.all([
    getStoredPlatformSmtp(),
    isPlatformSmtpConfigured(),
  ]);
  const envReady = !platformReady && isSmtpConfigured();

  const delivery = platformReady
    ? { label: "Platform SMTP", tone: "green" as const }
    : envReady
      ? { label: "Environment SMTP", tone: "amber" as const }
      : { label: "In-app outbox", tone: "slate" as const };

  return (
    <div>
      <ActionNotice saved={sp.saved} error={sp.error} />

      <PageHeader
        eyebrow="Platform admin"
        title="Settings"
        subtitle="Platform-wide delivery settings. Workspaces can still override these with their own SMTP details."
        actions={<Badge tone={delivery.tone}>{delivery.label}</Badge>}
      />

      <div className="mt-6 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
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
    </div>
  );
}
