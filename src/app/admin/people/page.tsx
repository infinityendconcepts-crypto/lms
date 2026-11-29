import { ShieldCheck, Sparkles, Users } from "lucide-react";
import { db } from "@/lib/db";
import { toggleSuperAdminAction } from "@/lib/actions/admin";
import { Avatar } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "People · Platform admin" };
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const [userCount, recentUsers, audits] = await Promise.all([
    db.user.count(),
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        memberships: {
          include: { tenant: { select: { name: true } } },
          take: 2,
        },
      },
    }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        actor: { select: { name: true } },
        tenant: { select: { name: true } },
      },
    }),
  ]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
        <ActionNotice saved={sp.saved} error={sp.error} />
        <div className="grid gap-5 lg:grid-cols-2">
          <section id="people" className="card scroll-mt-24 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Users className="size-3.5" /> Newest people
              </h2>
              <span className="text-[11px] text-slate-400">{userCount} total</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {recentUsers.map((user) => (
                <li key={user.id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-800">
                      {user.name}
                      {user.isSuperAdmin && <ShieldCheck className="size-3 text-brand-500" />}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {user.email}
                      {user.memberships.length > 0 &&
                        ` · ${user.memberships.map((m) => m.tenant.name).join(", ")}`}
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-400">{timeAgo(user.createdAt)}</span>
                  <form action={toggleSuperAdminAction}>
                    <input type="hidden" name="userId" value={user.id} />
                    <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                      {user.isSuperAdmin ? "Revoke admin" : "Make admin"}
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Sparkles className="size-3.5" /> Recent audit events
              </h2>
              <span className="text-[11px] text-slate-400">Newest first</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {audits.length === 0 ? (
                <li className="px-5 py-6 text-center text-xs text-slate-400">No events yet.</li>
              ) : (
                audits.map((event) => (
                  <li key={event.id} className="flex items-start gap-2 px-5 py-2.5">
                    <span className="mt-1 size-1.5 shrink-0 rounded-full bg-brand-400" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-slate-700">{event.action}</p>
                      <p className="truncate text-[10px] text-slate-400">
                        {event.actor?.name ?? "System"}
                        {event.tenant ? ` · ${event.tenant.name}` : ""}
                        {event.target ? ` · ${event.target.slice(0, 12)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(event.createdAt)}</span>
                  </li>
                ))
              )}
            </ul>
          </section>
        </div>
    </div>
  );
}
