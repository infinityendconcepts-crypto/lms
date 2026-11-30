import {
  Mail,
  Megaphone,
  MessageCircle,
  Phone,
  Send,
  ServerCog,
  ShieldCheck,
} from "lucide-react";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, PageHeader, PanelHeader, Tabs } from "@/components/ui";
import { db } from "@/lib/db";
import { saveSystemRibbonAction } from "@/lib/actions/admin";
import {
  savePlatformSmtpAction,
  sendPlatformTestEmailAction,
} from "@/lib/actions/platform-settings";
import {
  saveSmsSettingsAction,
  saveWhatsAppSettingsAction,
  sendTestSmsAction,
  sendTestWhatsAppAction,
} from "@/lib/actions/messaging-settings";
import { isSmtpConfigured } from "@/lib/email";
import {
  SMS_PROVIDERS,
  SMS_PROVIDER_LABELS,
  WHATSAPP_PROVIDERS,
  WHATSAPP_PROVIDER_LABELS,
  getStoredSmsSettings,
  getStoredWhatsAppSettings,
  isSmsConfigured,
  isWhatsAppConfigured,
} from "@/lib/messaging-config";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getStoredPlatformSmtp, isPlatformSmtpConfigured } from "@/lib/platform-smtp";
import { getSystemRibbon } from "@/lib/system-ribbon";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Settings · Platform admin" };
export const dynamic = "force-dynamic";

const TABS = ["smtp", "sms", "whatsapp", "ribbon"] as const;
type Tab = (typeof TABS)[number];

function tabHref(tab: Tab, notice: { saved?: string; error?: string }) {
  const params = new URLSearchParams({ tab });
  if (notice.saved) params.set("saved", notice.saved);
  if (notice.error) params.set("error", notice.error);
  return `/admin/settings?${params.toString()}`;
}

function ChannelHistory({
  title,
  history,
}: {
  title: string;
  history: {
    id: string;
    to: string;
    body: string;
    status: string;
    provider: string;
    createdAt: Date;
  }[];
}) {
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-3.5">
        <h2 className="text-xs font-bold text-slate-800">{title}</h2>
      </div>
      {history.length === 0 ? (
        <p className="px-5 py-6 text-center text-[11px] text-slate-400">
          No messages attempted yet.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {history.map((message) => (
            <div key={message.id} className="px-5 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11px] font-semibold text-slate-700">
                  {message.to}
                </p>
                <Badge
                  tone={
                    message.status === "SENT"
                      ? "green"
                      : message.status === "FAILED"
                        ? "red"
                        : "sky"
                  }
                >
                  {message.status.charAt(0) + message.status.slice(1).toLowerCase()}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-[10px] text-slate-500">{message.body}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">
                {message.provider} · {formatDate(message.createdAt, true)}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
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
  const [settings, platformReady, systemRibbon, smsSettings, whatsappSettings, smsReady, whatsappReady, smsHistory, whatsappHistory] =
    await Promise.all([
      getStoredPlatformSmtp(),
      isPlatformSmtpConfigured(),
      getSystemRibbon(),
      getStoredSmsSettings(),
      getStoredWhatsAppSettings(),
      isSmsConfigured(),
      isWhatsAppConfigured(),
      db.channelMessage.findMany({
        where: { channel: "SMS" },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      db.channelMessage.findMany({
        where: { channel: "WHATSAPP" },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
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
        subtitle="Platform-wide email, SMS and WhatsApp delivery plus the system announcement ribbon. Workspaces can still override email with their own SMTP details."
        actions={<Badge tone={delivery.tone}>{delivery.label}</Badge>}
      />

      <div className="mt-6">
        <Tabs
          items={[
            { href: tabHref("smtp", notice), label: "SMTP delivery" },
            { href: tabHref("sms", notice), label: "SMS" },
            { href: tabHref("whatsapp", notice), label: "WhatsApp" },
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

      {tab === "sms" && (
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <form action={saveSmsSettingsAction} className="card overflow-hidden">
            <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                <Phone className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">SMS delivery</h2>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                  Connect Twilio, Africa&apos;s Talking or a custom HTTP gateway. API keys are
                  encrypted with the platform secret and are never shown again.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={smsSettings.enabled}
                  className="size-3.5"
                />
                Use this channel for platform SMS
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="sms-provider">
                    Provider
                  </label>
                  <select
                    id="sms-provider"
                    name="provider"
                    className="select"
                    defaultValue={smsSettings.provider}
                  >
                    {SMS_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {SMS_PROVIDER_LABELS[provider]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="sms-sender">
                    Sender ID / from number
                  </label>
                  <input
                    id="sms-sender"
                    name="sender"
                    className="input"
                    defaultValue={smsSettings.sender}
                    placeholder="+27820000000 or NKANYEZI"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="sms-account-sid">
                    Twilio Account SID
                  </label>
                  <input
                    id="sms-account-sid"
                    name="accountSid"
                    className="input"
                    defaultValue={smsSettings.accountSid}
                    placeholder="AC…"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="sms-username">
                    Africa&apos;s Talking username
                  </label>
                  <input
                    id="sms-username"
                    name="username"
                    className="input"
                    defaultValue={smsSettings.username}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="sms-endpoint">
                    Custom endpoint URL
                  </label>
                  <input
                    id="sms-endpoint"
                    name="endpoint"
                    type="url"
                    className="input"
                    defaultValue={smsSettings.endpoint}
                    placeholder="https://sms.example.com/send"
                  />
                  <p className="mt-1 text-[10px] text-slate-400">
                    Custom endpoints receive JSON: <code>{`{ to, from, message }`}</code> with an
                    optional Bearer token.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="sms-api-key">
                    API key / auth token
                  </label>
                  <input
                    id="sms-api-key"
                    name="apiKey"
                    type="password"
                    className="input"
                    autoComplete="new-password"
                    placeholder={
                      smsSettings.apiKeyHint
                        ? `Stored: ${smsSettings.apiKeyHint}`
                        : "Not set"
                    }
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                  <input type="checkbox" name="clearApiKey" className="size-3.5" />
                  Clear stored key
                </label>
                <SubmitButton pendingText="Saving SMS…">Save SMS settings</SubmitButton>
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
                  <h2 className="text-sm font-bold text-slate-900">Channel status</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Messages are only sent when the channel is enabled and its required fields are
                    complete. Each attempt is recorded in the delivery history.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <span className="text-[11px] font-medium text-slate-600">SMS transport</span>
                <Badge tone={smsReady ? "green" : "slate"}>
                  {smsReady ? "Ready" : "Not configured"}
                </Badge>
              </div>
              <div className="border-t border-slate-100 px-5 py-4 text-[11px] leading-5 text-slate-500">
                Twilio needs an Account SID, auth token and sender. Africa&apos;s Talking needs a
                username, API key and sender. Custom gateways need an endpoint and optionally a
                Bearer token.
              </div>
            </section>

            <ChannelHistory title="Recent SMS delivery" history={smsHistory} />

            <form action={sendTestSmsAction} className="card overflow-hidden">
              <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                  <Send className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Send a test SMS</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Uses the saved channel settings. Save changes first.
                  </p>
                </div>
              </div>
              <div className="space-y-3 p-5">
                <div>
                  <label className="label" htmlFor="sms-test-to">
                    Test recipient
                  </label>
                  <input
                    id="sms-test-to"
                    name="to"
                    className="input"
                    placeholder="+27820000000"
                    required
                  />
                </div>
                <SubmitButton variant="secondary" pendingText="Sending…">
                  <Send className="inline size-3.5" /> Send test SMS
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <form action={saveWhatsAppSettingsAction} className="card overflow-hidden">
            <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <MessageCircle className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">WhatsApp delivery</h2>
                <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                  Connect Meta WhatsApp Cloud API or Twilio WhatsApp. Access tokens are encrypted
                  at rest and never shown again.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={whatsappSettings.enabled}
                  className="size-3.5"
                />
                Use this channel for platform WhatsApp messages
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="whatsapp-provider">
                    Provider
                  </label>
                  <select
                    id="whatsapp-provider"
                    name="provider"
                    className="select"
                    defaultValue={whatsappSettings.provider}
                  >
                    {WHATSAPP_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {WHATSAPP_PROVIDER_LABELS[provider]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="whatsapp-phone-number-id">
                    Meta phone number ID
                  </label>
                  <input
                    id="whatsapp-phone-number-id"
                    name="phoneNumberId"
                    className="input"
                    defaultValue={whatsappSettings.phoneNumberId}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="whatsapp-business-account-id">
                    Meta business account ID
                  </label>
                  <input
                    id="whatsapp-business-account-id"
                    name="businessAccountId"
                    className="input"
                    defaultValue={whatsappSettings.businessAccountId}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="whatsapp-account-sid">
                    Twilio Account SID
                  </label>
                  <input
                    id="whatsapp-account-sid"
                    name="accountSid"
                    className="input"
                    defaultValue={whatsappSettings.accountSid}
                    placeholder="AC…"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="whatsapp-sender">
                    Twilio WhatsApp sender
                  </label>
                  <input
                    id="whatsapp-sender"
                    name="sender"
                    className="input"
                    defaultValue={whatsappSettings.sender}
                    placeholder="+14155238886"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="whatsapp-access-token">
                    Access token
                  </label>
                  <input
                    id="whatsapp-access-token"
                    name="accessToken"
                    type="password"
                    className="input"
                    autoComplete="new-password"
                    placeholder={
                      whatsappSettings.accessTokenHint
                        ? `Stored: ${whatsappSettings.accessTokenHint}`
                        : "Not set"
                    }
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                  <input type="checkbox" name="clearAccessToken" className="size-3.5" />
                  Clear stored token
                </label>
                <SubmitButton pendingText="Saving WhatsApp…">Save WhatsApp settings</SubmitButton>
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
                  <h2 className="text-sm font-bold text-slate-900">Channel status</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Meta needs a phone number ID and access token. Twilio needs an Account SID,
                    auth token and WhatsApp sender.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <span className="text-[11px] font-medium text-slate-600">WhatsApp transport</span>
                <Badge tone={whatsappReady ? "green" : "slate"}>
                  {whatsappReady ? "Ready" : "Not configured"}
                </Badge>
              </div>
              <div className="border-t border-slate-100 px-5 py-4 text-[11px] leading-5 text-slate-500">
                Business-initiated conversations may require an approved template and opted-in
                recipients. Test numbers usually allow a free-form test message.
              </div>
            </section>

            <ChannelHistory title="Recent WhatsApp delivery" history={whatsappHistory} />

            <form action={sendTestWhatsAppAction} className="card overflow-hidden">
              <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Send className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Send a test WhatsApp</h2>
                  <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                    Uses the saved channel settings. Save changes first.
                  </p>
                </div>
              </div>
              <div className="space-y-3 p-5">
                <div>
                  <label className="label" htmlFor="whatsapp-test-to">
                    Test recipient
                  </label>
                  <input
                    id="whatsapp-test-to"
                    name="to"
                    className="input"
                    placeholder="+27820000000"
                    required
                  />
                </div>
                <SubmitButton variant="secondary" pendingText="Sending…">
                  <Send className="inline size-3.5" /> Send test WhatsApp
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
