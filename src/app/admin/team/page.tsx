import {
  CalendarClock,
  CheckCircle2,
  Clock3,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCog,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import { toggleSuperAdminAction } from "@/lib/actions/admin";
import {
  assignPlatformRoleAction,
  createPlatformDelegationAction,
  createPlatformRoleAction,
  deletePlatformDelegationAction,
  deletePlatformRoleAction,
  removePlatformRoleAction,
  revokePlatformDelegationAction,
  updatePlatformRoleAction,
} from "@/lib/actions/platform-team";
import {
  hasPlatformPermission,
  parsePlatformPermissions,
  PLATFORM_PERMISSIONS,
  requirePlatformAdmin,
  type PlatformPermissionDefinition,
} from "@/lib/platform-access";
import { ActionNotice } from "@/components/admin/ActionNotice";
import { SubmitButton } from "@/components/SubmitButton";
import { Avatar, Badge, EmptyState, Tabs } from "@/components/ui";
import { formatDate, nowMs } from "@/lib/utils";

export const metadata = { title: "Team & roles · Platform admin" };
export const dynamic = "force-dynamic";

type Tab = "members" | "roles" | "delegations";

const TABS: Tab[] = ["members", "roles", "delegations"];

function tabHref(tab: Tab) {
  return `/admin/team?tab=${tab}`;
}

function groupPermissions() {
  const groups = new Map<string, PlatformPermissionDefinition[]>();
  for (const permission of PLATFORM_PERMISSIONS) {
    const list = groups.get(permission.group) ?? [];
    list.push(permission);
    groups.set(permission.group, list);
  }
  return Array.from(groups.entries());
}

function datetimeLocal(date: Date) {
  return date.toISOString().slice(0, 16);
}

function delegationState(delegation: {
  active: boolean;
  startsAt: Date;
  endsAt: Date;
}) {
  const now = Date.now();
  if (!delegation.active) return { label: "Revoked", tone: "slate" as const };
  if (delegation.endsAt.getTime() <= now) return { label: "Ended", tone: "slate" as const };
  if (delegation.startsAt.getTime() > now) return { label: "Scheduled", tone: "amber" as const };
  return { label: "Active now", tone: "green" as const };
}

function PermissionChecks({
  selected,
  disabled = false,
}: {
  selected: string[];
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {groupPermissions().map(([group, permissions]) => (
        <div key={group} className="rounded-xl border border-slate-100 bg-white p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {group}
          </p>
          <div className="space-y-1.5">
            {permissions.map((permission) => (
              <label
                key={permission.key}
                className="flex items-start gap-2 text-[11px] leading-4 text-slate-600"
                title={permission.description}
              >
                <input
                  type="checkbox"
                  name="permissions"
                  value={permission.key}
                  defaultChecked={selected.includes("*") || selected.includes(permission.key)}
                  disabled={disabled}
                  className="mt-0.5 size-3.5"
                />
                <span>
                  {permission.label}
                  {permission.description && (
                    <span className="block text-[10px] text-slate-400">{permission.description}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const { session, access } = await requirePlatformAdmin("platform.team.view");
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "members";
  const canManageTeam = hasPlatformPermission(access.permissions, "platform.team.manage");
  const canManageRoles = hasPlatformPermission(access.permissions, "platform.roles.manage");
  const canManageDelegations = hasPlatformPermission(
    access.permissions,
    "platform.delegations.manage"
  );
  const canAssignOwner = access.isSuperAdmin;

  const [users, roles, delegations, assignments, totalUsers] = await Promise.all([
    db.user.findMany({
      orderBy: { name: "asc" },
      take: 200,
      select: {
        id: true,
        name: true,
        email: true,
        isSuperAdmin: true,
        createdAt: true,
        platformAssignments: {
          include: { role: { select: { id: true, name: true, key: true } } },
        },
        memberships: {
          select: { tenant: { select: { name: true } } },
          take: 2,
        },
      },
    }),
    db.platformRole.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }] }),
    db.platformDelegation.findMany({
      include: {
        role: { select: { name: true, key: true } },
        fromUser: { select: { name: true, email: true } },
        toUser: { select: { name: true, email: true } },
      },
      orderBy: { startsAt: "desc" },
      take: 60,
    }),
    db.platformRoleAssignment.count(),
    db.user.count(),
  ]);

  const now = nowMs();
  const activeCover = delegations.filter(
    (item) => item.active && item.startsAt.getTime() <= now && item.endsAt.getTime() > now
  ).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6 lg:py-4">
      <ActionNotice saved={sp.saved} error={sp.error} />

      <div className="mt-6 mb-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <UserCog className="size-4 text-brand-500" /> Team & roles
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Give teammates only the platform access they need. Cover assignments hand a role to
          someone else for a fixed period, such as leave.
        </p>
      </div>

      <Tabs
        current={tabHref(tab)}
        items={[
          { href: tabHref("members"), label: "Team", count: assignments },
          { href: tabHref("roles"), label: "Roles & permissions", count: roles.length },
          { href: tabHref("delegations"), label: "Cover & leave", count: activeCover },
        ]}
      />

      {tab === "members" && (
        <div className="space-y-4">
          {canManageTeam && (
            <details className="card overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Plus className="size-4 text-brand-500" /> Assign a platform role
                </span>
                <Badge tone="brand">New</Badge>
              </summary>
              <form
                action={assignPlatformRoleAction}
                className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              >
                <div>
                  <label className="label" htmlFor="assign-user">
                    Person
                  </label>
                  <select id="assign-user" name="userId" className="select" required>
                    <option value="">Choose a person</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name} · {user.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="assign-role">
                    Role
                  </label>
                  <select id="assign-role" name="roleId" className="select" required>
                    <option value="">Choose a role</option>
                    {roles
                      .filter((role) => canAssignOwner || role.key !== "PLATFORM_OWNER")
                      .map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                  </select>
                </div>
                <SubmitButton pendingText="Assigning…">Assign role</SubmitButton>
              </form>
            </details>
          )}

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Users className="size-3.5" /> Platform team
              </h3>
              <span className="text-[11px] text-slate-400">{totalUsers} accounts</span>
            </div>
            {users.length === 0 ? (
              <EmptyState title="No accounts yet" description="Invite people through a workspace first." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {users.map((user) => (
                  <li key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Avatar name={user.name} src={null} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-800">
                        {user.name}
                        {user.isSuperAdmin && (
                          <ShieldCheck className="size-3.5 text-brand-500" aria-label="Super admin" />
                        )}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {user.email}
                        {user.memberships.length > 0 &&
                          ` · ${user.memberships.map((m) => m.tenant.name).join(", ")}`}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {user.platformAssignments.map((assignment) => (
                          <span key={assignment.id} className="inline-flex items-center gap-1">
                            <Badge tone="brand">{assignment.role.name}</Badge>
                            {canManageTeam && (canAssignOwner || assignment.role.key !== "PLATFORM_OWNER") && (
                              <form action={removePlatformRoleAction}>
                                <input type="hidden" name="assignmentId" value={assignment.id} />
                                <SubmitButton
                                  variant="ghost"
                                  className="btn-sm px-1.5 text-rose-500"
                                  confirm={`Remove ${assignment.role.name} from ${user.name}?`}
                                >
                                  <Trash2 className="size-3" />
                                </SubmitButton>
                              </form>
                            )}
                          </span>
                        ))}
                        {user.platformAssignments.length === 0 && !user.isSuperAdmin && (
                          <Badge tone="slate">No platform role</Badge>
                        )}
                      </div>
                    </div>
                    {canManageTeam && canAssignOwner && user.id !== session.user.id && (
                      <form action={toggleSuperAdminAction}>
                        <input type="hidden" name="userId" value={user.id} />
                        <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                          {user.isSuperAdmin ? "Revoke admin" : "Make admin"}
                        </SubmitButton>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "roles" && (
        <div className="space-y-4">
          {canManageRoles && (
            <details className="card overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Plus className="size-4 text-brand-500" /> Create a role
                </span>
                <Badge tone="brand">CRUD</Badge>
              </summary>
              <form action={createPlatformRoleAction} className="space-y-4 border-t border-slate-100 bg-slate-50/60 p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="label" htmlFor="new-role-name">
                      Name
                    </label>
                    <input id="new-role-name" name="name" className="input" required maxLength={60} />
                  </div>
                  <div>
                    <label className="label" htmlFor="new-role-key">
                      Key
                    </label>
                    <input
                      id="new-role-key"
                      name="key"
                      className="input font-mono uppercase"
                      placeholder="CONTENT_ADMIN"
                      maxLength={60}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="new-role-description">
                      Description
                    </label>
                    <input id="new-role-description" name="description" className="input" maxLength={300} />
                  </div>
                </div>
                <PermissionChecks selected={[]} />
                <SubmitButton pendingText="Creating role…">Create role</SubmitButton>
              </form>
            </details>
          )}

          <div className="grid gap-3 lg:grid-cols-2">
            {roles.map((role) => {
              const permissions = parsePlatformPermissions(role.permissions);
              const locked = role.key === "PLATFORM_OWNER";
              return (
                <details key={role.id} className="card overflow-hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold text-slate-800">{role.name}</span>
                      <span className="block truncate font-mono text-[10px] text-slate-400">{role.key}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {role.isSystem && <Badge tone="slate">System</Badge>}
                      <Badge tone={permissions.includes("*") ? "green" : "brand"}>
                        {permissions.includes("*") ? "All permissions" : `${permissions.length} permissions`}
                      </Badge>
                    </span>
                  </summary>
                  <div className="border-t border-slate-100 bg-slate-50/60 p-5">
                    <p className="mb-4 text-[11px] leading-5 text-slate-500">
                      {role.description || "No description yet."}
                    </p>
                    {canManageRoles && !locked ? (
                      <form action={updatePlatformRoleAction} className="space-y-4">
                        <input type="hidden" name="roleId" value={role.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`role-name-${role.id}`}>
                              Name
                            </label>
                            <input
                              id={`role-name-${role.id}`}
                              name="name"
                              className="input"
                              defaultValue={role.name}
                              maxLength={60}
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`role-description-${role.id}`}>
                              Description
                            </label>
                            <input
                              id={`role-description-${role.id}`}
                              name="description"
                              className="input"
                              defaultValue={role.description ?? ""}
                              maxLength={300}
                            />
                          </div>
                        </div>
                        <PermissionChecks selected={permissions} disabled={locked} />
                        <SubmitButton pendingText="Saving…">Save role</SubmitButton>
                      </form>
                    ) : null}
                    {canManageRoles && !locked && !role.isSystem && (
                      <form action={deletePlatformRoleAction} className="mt-3">
                        <input type="hidden" name="roleId" value={role.id} />
                        <SubmitButton
                          variant="danger"
                          confirm={`Delete ${role.name}?`}
                        >
                          Delete role
                        </SubmitButton>
                      </form>
                    )}
                    {!canManageRoles || locked ? (
                      <div className="flex flex-wrap gap-1.5">
                        {permissions.includes("*") ? (
                          <Badge tone="green">Full platform access</Badge>
                        ) : (
                          permissions.map((permission) => (
                            <Badge key={permission} tone="slate">
                              {PLATFORM_PERMISSIONS.find((p) => p.key === permission)?.label ?? permission}
                            </Badge>
                          ))
                        )}
                      </div>
                    ) : null}
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      )}

      {tab === "delegations" && (
        <div className="space-y-4">
          {canManageDelegations && (
            <details className="card overflow-hidden" open>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <CalendarClock className="size-4 text-brand-500" /> Add just-in-time cover
                </span>
                <Badge tone="brand">Time based</Badge>
              </summary>
              <form
                action={createPlatformDelegationAction}
                className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="label" htmlFor="cover-from">
                    Person who is away
                  </label>
                  <select id="cover-from" name="fromUserId" className="select" required>
                    <option value="">Choose a person</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name} · {user.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="cover-to">
                    Stand-in
                  </label>
                  <select id="cover-to" name="toUserId" className="select" required>
                    <option value="">Choose a stand-in</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name} · {user.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="cover-role">
                    Role to cover
                  </label>
                  <select id="cover-role" name="roleId" className="select" required>
                    <option value="">Choose a role</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="cover-start">
                    Starts
                  </label>
                  <input
                    id="cover-start"
                    name="startsAt"
                    type="datetime-local"
                    className="input"
                    defaultValue={datetimeLocal(new Date())}
                    required
                  />
                </div>
                <div>
                  <label className="label" htmlFor="cover-end">
                    Ends
                  </label>
                  <input
                    id="cover-end"
                    name="endsAt"
                    type="datetime-local"
                    className="input"
                    defaultValue={datetimeLocal(new Date(now + 7 * 86_400_000))}
                    required
                  />
                </div>
                <div>
                  <label className="label" htmlFor="cover-reason">
                    Reason
                  </label>
                  <input
                    id="cover-reason"
                    name="reason"
                    className="input"
                    placeholder="Leave, off site, sick day…"
                    maxLength={200}
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <SubmitButton pendingText="Scheduling cover…">Schedule cover</SubmitButton>
                </div>
              </form>
            </details>
          )}

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Sparkles className="size-3.5" /> Cover assignments
              </h3>
              <span className="text-[11px] text-slate-400">{activeCover} active now</span>
            </div>
            {delegations.length === 0 ? (
              <EmptyState
                icon={<Clock3 className="size-5" />}
                title="No cover assignments"
                description="Schedule a temporary handover when someone is off or on leave."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {delegations.map((delegation) => {
                  const state = delegationState(delegation);
                  return (
                    <div key={delegation.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
                          {delegation.fromUser.name}
                          <span className="text-slate-300">→</span>
                          {delegation.toUser.name}
                          <Badge tone="brand">{delegation.role.name}</Badge>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {formatDate(delegation.startsAt)} – {formatDate(delegation.endsAt)}
                          {delegation.reason ? ` · ${delegation.reason}` : ""}
                        </p>
                      </div>
                      <Badge tone={state.tone}>
                        {state.label === "Active now" && (
                          <CheckCircle2 className="mr-1 inline size-3" />
                        )}
                        {state.label}
                      </Badge>
                      {canManageDelegations && (
                        <div className="flex items-center gap-1.5">
                          {delegation.active && state.label !== "Ended" && (
                            <form action={revokePlatformDelegationAction}>
                              <input type="hidden" name="delegationId" value={delegation.id} />
                              <SubmitButton variant="ghost" className="btn-sm" pendingText="…">
                                Revoke
                              </SubmitButton>
                            </form>
                          )}
                          <form action={deletePlatformDelegationAction}>
                            <input type="hidden" name="delegationId" value={delegation.id} />
                            <SubmitButton
                              variant="ghost"
                              className="btn-sm px-1.5 text-rose-500"
                              confirm="Delete this cover assignment?"
                            >
                              <Trash2 className="size-3" />
                            </SubmitButton>
                          </form>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
