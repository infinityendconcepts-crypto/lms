import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/platform-access";
import { getFrontendContent } from "@/lib/frontend-content";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui";
import { AdminSidebarNav } from "@/components/admin/AdminSidebarNav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [{ session, access }, content] = await Promise.all([
    requirePlatformAdmin(),
    getFrontendContent(),
  ]);
  const logoProps = { name: content.site.productName, accent: content.site.productSuffix };

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-800 bg-slate-950 text-white lg:flex">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-800 px-5">
          <Logo size="sm" inverted {...logoProps} />
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/70">
            Admin
          </span>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto px-3 py-5">
          <AdminSidebarNav permissions={access.permissions} />
        </div>

        <div className="shrink-0 border-t border-slate-800 p-3">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="size-3.5" /> Back to app
          </Link>
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-white/5 p-2">
            <Avatar name={session.user.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{session.user.name}</p>
              <p className="truncate text-[10px] text-slate-500">{session.user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="lg:pl-64">
        <details className="group border-b border-slate-800 bg-slate-950 text-white lg:hidden">
          <summary className="flex h-14 cursor-pointer list-none items-center justify-between px-4 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-3">
              <Logo size="sm" inverted {...logoProps} />
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/70">
                Admin
              </span>
            </span>
            <ChevronDown className="size-4 text-slate-400 transition group-open:rotate-180" />
          </summary>
          <div className="thin-scroll max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-t border-slate-800 px-3 pb-5 pt-4">
            <AdminSidebarNav permissions={access.permissions} />
            <Link
              href="/dashboard"
              className="mt-4 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="size-3.5" /> Back to app
            </Link>
          </div>
        </details>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
