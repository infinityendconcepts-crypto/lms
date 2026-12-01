"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Building2,
  CreditCard,
  Globe2,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Megaphone,
  ScrollText,
  Settings2,
  Tag,
  UserCog,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { canViewAdminPage } from "@/lib/platform-permissions";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Platform",
    items: [
      { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/support", label: "Support desk", icon: LifeBuoy },
      { href: "/admin/logs", label: "Logs", icon: ScrollText },
    ],
  },
  {
    label: "Control center",
    items: [
      { href: "/admin/workspaces", label: "Workspaces", icon: Building2 },
      { href: "/admin/finance", label: "Finance", icon: Wallet },
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
      { href: "/admin/billing", label: "Payments & billing", icon: CreditCard },
      { href: "/admin/plans", label: "Plans & promotions", icon: Tag },
      { href: "/admin/crm", label: "CRM & marketing", icon: Megaphone },
      { href: "/admin/team", label: "Team & roles", icon: UserCog },
      { href: "/admin/outbox", label: "Email outbox", icon: Mail },
      { href: "/admin/frontend", label: "Frontend", icon: Globe2 },
      { href: "/admin/settings", label: "Settings", icon: Settings2 },
    ],
  },
];

export function AdminSidebarNav({
  onNavigate,
  permissions = ["*"],
}: {
  onNavigate?: () => void;
  permissions?: string[];
}) {
  const pathname = usePathname();
  const [hash, setHash] = useState("");

  useEffect(() => {
    const update = () => setHash(window.location.hash);
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  function isActive(item: Item) {
    const [hrefPath, hrefHash] = item.href.split("#");
    if (hrefHash) return pathname === hrefPath && hash === `#${hrefHash}`;
    if (item.exact) return pathname === hrefPath;
    return pathname === hrefPath || pathname.startsWith(`${hrefPath}/`);
  }

  return (
    <nav className="space-y-5">
      {GROUPS.map((group) => {
        const items = group.items.filter((item) => canViewAdminPage(permissions, item.href));
        if (items.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              {group.label}
            </p>
            <div className="space-y-1">
              {items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    data-active={active}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-white/10 hover:text-white",
                      active && "bg-white/10 text-white shadow-sm ring-1 ring-white/10"
                    )}
                  >
                    <Icon
                      className={cn("size-4 shrink-0", active ? "text-brand-300" : "text-slate-500")}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
