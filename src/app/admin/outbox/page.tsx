import { Mail } from "lucide-react";
import { db } from "@/lib/db";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { Badge } from "@/components/ui";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Email outbox · Platform admin" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePlatformAdmin("platform.outbox.view");
  const outbox = await db.emailMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
        <section id="outbox" className="card mt-5 scroll-mt-24 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Mail className="size-3.5" /> Email outbox
            </h2>
            <span className="text-[11px] text-slate-400">Dev transport · swap in src/lib/email.ts</span>
          </div>
          {outbox.length === 0 ? (
            <p className="px-5 py-6 text-center text-xs text-slate-400">No messages sent yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {outbox.map((message) => (
                <li key={message.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{message.subject}</p>
                    <p className="truncate text-[11px] text-slate-400">
                      to {message.to} · {message.kind.toLowerCase()}
                    </p>
                  </div>
                  <Badge tone={message.sentAt ? "green" : "amber"}>
                    {message.sentAt ? "sent" : "queued"}
                  </Badge>
                  <span className="text-[10px] text-slate-400">{timeAgo(message.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
    </div>
  );
}
