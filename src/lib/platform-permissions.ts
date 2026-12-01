export type PlatformPermissionDefinition = {
  key: string;
  label: string;
  group: string;
  description?: string;
};

/** The permission catalogue that gates platform-admin pages and actions. */
export const PLATFORM_PERMISSIONS: PlatformPermissionDefinition[] = [
  { key: "platform.overview.view", label: "View overview", group: "Overview" },
  {
    key: "platform.team.view",
    label: "View team",
    group: "Team",
    description: "See team members and role assignments.",
  },
  {
    key: "platform.team.manage",
    label: "Manage team",
    group: "Team",
    description: "Assign and remove platform roles.",
  },
  {
    key: "platform.roles.manage",
    label: "Manage roles",
    group: "Team",
    description: "Create, edit and delete roles and permissions.",
  },
  {
    key: "platform.delegations.manage",
    label: "Manage cover",
    group: "Team",
    description: "Create and revoke time-based role delegations.",
  },
  { key: "platform.workspaces.manage", label: "Manage workspaces", group: "Workspaces" },
  {
    key: "platform.billing.manage",
    label: "Manage billing",
    group: "Billing",
    description: "Review payment requests and configure gateways.",
  },
  {
    key: "platform.invoices.manage",
    label: "Manage invoices",
    group: "Billing",
    description: "Create invoices and mark them paid or unpaid.",
  },
  {
    key: "platform.finance.manage",
    label: "Manage finance",
    group: "Finance",
    description: "Track subscriptions, payment history, invoices and renewals.",
  },
  {
    key: "platform.crm.manage",
    label: "Manage CRM",
    group: "CRM",
    description: "Manage marketing contacts and send email, SMS or WhatsApp campaigns.",
  },
  { key: "platform.plans.manage", label: "Manage plans", group: "Plans" },
  {
    key: "platform.support.manage",
    label: "Manage support",
    group: "Support",
    description: "Reply to tickets and change their status.",
  },
  { key: "platform.logs.view", label: "View logs", group: "Audit" },
  { key: "platform.outbox.view", label: "View email outbox", group: "Audit" },
  {
    key: "platform.settings.manage",
    label: "Manage settings",
    group: "Settings",
    description: "Edit platform-wide SMTP, SMS and WhatsApp delivery and the system ribbon.",
  },
  {
    key: "platform.frontend.manage",
    label: "Manage frontend",
    group: "Settings",
    description: "Edit public site copy, branding, auth and onboarding content.",
  },
];

export const ALL_PERMISSION_KEYS = ["*", ...PLATFORM_PERMISSIONS.map((p) => p.key)];
const VALID_KEYS = new Set(ALL_PERMISSION_KEYS);

export function parsePlatformPermissions(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((key): key is string => typeof key === "string" && VALID_KEYS.has(key)))
    );
  } catch {
    return [];
  }
}

export function hasPlatformPermission(permissions: string[], key: string) {
  return permissions.includes("*") || permissions.includes(key);
}

export type DefaultPlatformRole = {
  key: string;
  name: string;
  description: string;
  permissions: string[];
};

export const DEFAULT_PLATFORM_ROLES: DefaultPlatformRole[] = [
  {
    key: "PLATFORM_OWNER",
    name: "Platform owner",
    description: "Full access to every platform-admin area.",
    permissions: ["*"],
  },
  {
    key: "BILLING_MANAGER",
    name: "Billing manager",
    description: "Confirms payments, issues invoices and reviews billing logs.",
    permissions: [
      "platform.overview.view",
      "platform.billing.manage",
      "platform.invoices.manage",
      "platform.finance.manage",
      "platform.reports.view",
      "platform.plans.manage",
      "platform.logs.view",
    ],
  },
  {
    key: "SUPPORT_LEAD",
    name: "Support lead",
    description: "Handles tickets and reads the email outbox.",
    permissions: [
      "platform.overview.view",
      "platform.support.manage",
      "platform.outbox.view",
      "platform.logs.view",
    ],
  },
  {
    key: "OPERATIONS",
    name: "Operations",
    description: "Manages workspaces, plans, frontend content and temporary role cover.",
    permissions: [
      "platform.overview.view",
      "platform.workspaces.manage",
      "platform.plans.manage",
      "platform.crm.manage",
      "platform.team.view",
      "platform.team.manage",
      "platform.delegations.manage",
      "platform.frontend.manage",
      "platform.logs.view",
    ],
  },
  {
    key: "AUDITOR",
    name: "Auditor",
    description: "Read-only access to the platform overview, reports and logs.",
    permissions: ["platform.overview.view", "platform.reports.view", "platform.logs.view", "platform.outbox.view"],
  },
];

export const ADMIN_PAGE_PERMISSION: Record<string, string> = {
  "/admin/dashboard": "platform.overview.view",
  "/admin/support": "platform.support.manage",
  "/admin/logs": "platform.logs.view",
  "/admin/workspaces": "platform.workspaces.manage",
  "/admin/billing": "platform.billing.manage",
  "/admin/finance": "platform.finance.manage",
  "/admin/reports": "platform.reports.view",
  "/admin/crm": "platform.crm.manage",
  "/admin/plans": "platform.plans.manage",
  "/admin/team": "platform.team.view",
  "/admin/outbox": "platform.outbox.view",
  "/admin/settings": "platform.settings.manage",
  "/admin/frontend": "platform.frontend.manage",
};

export function canViewAdminPage(permissions: string[], href: string) {
  if (href === "/admin/finance" || href.startsWith("/admin/finance/")) {
    return (
      hasPlatformPermission(permissions, "platform.finance.manage") ||
      hasPlatformPermission(permissions, "platform.invoices.manage")
    );
  }
  if (href === "/admin/reports" || href.startsWith("/admin/reports/")) {
    return hasPlatformPermission(permissions, "platform.reports.view");
  }
  const permission = Object.entries(ADMIN_PAGE_PERMISSION).find(
    ([path]) => href === path || href.startsWith(`${path}/`)
  )?.[1];
  return permission ? hasPlatformPermission(permissions, permission) : true;
}
