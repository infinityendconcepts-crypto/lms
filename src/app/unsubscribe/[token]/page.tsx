import Link from "next/link";
import { CheckCircle2, MailX } from "lucide-react";
import { Logo } from "@/components/Logo";
import { db } from "@/lib/db";
import { getFrontendContent } from "@/lib/frontend-content";

export const dynamic = "force-dynamic";
export const metadata = { title: "Unsubscribe" };

function maskAddress(address: string) {
  if (address.includes("@")) {
    const [local, domain] = address.split("@");
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}${"*".repeat(Math.max(2, local.length - visible.length))}@${domain}`;
  }
  return `${address.slice(0, 3)}${"*".repeat(Math.max(3, address.length - 3))}`;
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const [{ token }, sp, content] = await Promise.all([
    params,
    searchParams,
    getFrontendContent(),
  ]);
  const recipient = await db.crmCampaignRecipient.findUnique({
    where: { trackingToken: token },
    select: {
      id: true,
      address: true,
      unsubscribedAt: true,
      campaign: { select: { name: true } },
      contact: { select: { name: true, unsubscribedAt: true } },
    },
  });

  const alreadyUnsubscribed = Boolean(
    recipient?.unsubscribedAt || recipient?.contact?.unsubscribedAt
  );
  const complete = sp.done === "1" || alreadyUnsubscribed;

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-5 py-12">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex justify-center">
          <Logo size="lg" name={content.site.productName} accent={content.site.productSuffix} />
        </div>

        <div className="card p-6 sm:p-8">
          {!recipient ? (
            <div className="text-center">
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                <MailX className="size-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">This link is not valid</h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                This unsubscribe link is unknown or has expired. If you keep receiving marketing
                email, reply to the message and ask us to remove you.
              </p>
            </div>
          ) : complete ? (
            <div className="text-center">
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="size-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                {sp.done === "1" ? "You're unsubscribed" : "You're already unsubscribed"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                We will not send marketing messages to{" "}
                <span className="font-medium text-slate-700">{maskAddress(recipient.address)}</span>.
                Essential account or billing messages may still be sent when needed.
              </p>
            </div>
          ) : (
            <div>
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <MailX className="size-6" />
              </div>
              <h1 className="text-xl font-bold text-center text-slate-900">
                Unsubscribe from marketing?
              </h1>
              <p className="mt-2 text-center text-sm leading-6 text-slate-500">
                {recipient.contact?.name ? `${recipient.contact.name}, we` : "We"} will stop sending
                you marketing messages to{" "}
                <span className="font-medium text-slate-700">{maskAddress(recipient.address)}</span>.
                You can opt back in later from your account settings or by contacting us.
              </p>
              {sp.error && (
                <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {sp.error}
                </p>
              )}
              <form
                method="post"
                action={`/api/crm/unsubscribe/${encodeURIComponent(token)}`}
                className="mt-6"
              >
                <button type="submit" className="btn-primary w-full">
                  Confirm unsubscribe
                </button>
              </form>
              <p className="mt-3 text-center text-[11px] text-slate-400">
                Sent by {content.site.productName}
                {recipient.campaign?.name ? ` · ${recipient.campaign.name}` : ""}
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          <Link href="/" className="font-semibold text-slate-500 hover:text-slate-700">
            Back to {content.site.productName}
          </Link>
        </p>
      </div>
    </div>
  );
}
