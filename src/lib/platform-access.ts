import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  DEFAULT_PLATFORM_ROLES,
  hasPlatformPermission,
  parsePlatformPermissions,
} from "@/lib/platform-permissions";

export {
  ADMIN_PAGE_PERMISSION,
  ALL_PERMISSION_KEYS,
  DEFAULT_PLATFORM_ROLES,
  PLATFORM_PERMISSIONS,
  canViewAdminPage,
  hasPlatformPermission,
  parsePlatformPermissions,
} from "@/lib/platform-permissions";
export type {
  DefaultPlatformRole,
  PlatformPermissionDefinition,
} from "@/lib/platform-permissions";

export type PlatformRoleView = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
};

export type PlatformDelegationView = PlatformRoleView & {
  id: string;
  fromUser: { id: string; name: string; email: string };
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  active: boolean;
};

export type PlatformAccess = {
  isSuperAdmin: boolean;
  canAccess: boolean;
  permissions: string[];
  roles: PlatformRoleView[];
  delegatedRoles: PlatformDelegationView[];
};

function toRoleView(role: {
  id: string;
  key: string;
  name: string;
  description: string | null;
  permissions: string;
  isSystem: boolean;
}): PlatformRoleView {
  return { ...role, permissions: parsePlatformPermissions(role.permissions) };
}

/** Idempotent bootstrap so existing installations gain roles without a migration script. */
export const ensurePlatformRoles = cache(async (actorId?: string) => {
  const keys = DEFAULT_PLATFORM_ROLES.map((role) => role.key);
  const existing = await db.platformRole.findMany({
    where: { key: { in: keys } },
    select: { id: true, key: true, name: true, description: true, permissions: true, isSystem: true },
  });
  const existingByKey = new Map(existing.map((role) => [role.key, role]));

  for (const role of DEFAULT_PLATFORM_ROLES) {
    const permissions = JSON.stringify(role.permissions);
    const current = existingByKey.get(role.key);

    if (!current) {
      await db.platformRole.upsert({
        where: { key: role.key },
        create: {
          key: role.key,
          name: role.name,
          description: role.description,
          permissions,
          isSystem: true,
        },
        update: {},
      });
      continue;
    }

    // System roles are locked in the admin UI, so refreshing them here keeps
    // newly added permissions available to existing installations.
    if (
      current.isSystem &&
      (current.name !== role.name ||
        current.description !== role.description ||
        current.permissions !== permissions)
    ) {
      await db.platformRole.update({
        where: { key: role.key },
        data: { name: role.name, description: role.description, permissions },
      });
    }
  }

  if (!actorId) return;
  const actor = await db.user.findUnique({
    where: { id: actorId },
    select: { isSuperAdmin: true },
  });
  if (!actor?.isSuperAdmin) return;

  const owner = await db.platformRole.findUnique({
    where: { key: "PLATFORM_OWNER" },
    select: { id: true },
  });
  if (!owner) return;
  await db.platformRoleAssignment.upsert({
    where: { userId_roleId: { userId: actorId, roleId: owner.id } },
    create: { userId: actorId, roleId: owner.id, createdById: actorId },
    update: {},
  });
});

export const getPlatformAccess = cache(async (userId: string): Promise<PlatformAccess> => {
  const now = new Date();
  const [user, assignments, delegations] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { isSuperAdmin: true } }),
    db.platformRoleAssignment.findMany({
      where: { userId },
      include: { role: true },
      orderBy: { createdAt: "asc" },
    }),
    db.platformDelegation.findMany({
      where: {
        toUserId: userId,
        active: true,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      include: {
        role: true,
        fromUser: { select: { id: true, name: true, email: true } },
      },
      orderBy: { endsAt: "asc" },
    }),
  ]);

  const roles = assignments.map((assignment) => toRoleView(assignment.role));
  const delegatedRoles: PlatformDelegationView[] = delegations.map((delegation) => ({
    ...toRoleView(delegation.role),
    id: delegation.id,
    fromUser: delegation.fromUser,
    startsAt: delegation.startsAt,
    endsAt: delegation.endsAt,
    reason: delegation.reason,
    active: delegation.active,
  }));

  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const permissions = Array.from(
    new Set([
      ...(isSuperAdmin ? ["*"] : []),
      ...roles.flatMap((role) => role.permissions),
      ...delegatedRoles.flatMap((role) => role.permissions),
    ])
  );

  return {
    isSuperAdmin,
    canAccess: isSuperAdmin || roles.length > 0 || delegatedRoles.length > 0,
    permissions,
    roles,
    delegatedRoles,
  };
});

/** Users who currently hold a given permission, including active cover delegates. */
export async function platformUsersWithPermission(permission: string) {
  const candidates = await db.user.findMany({
    where: {
      OR: [
        { isSuperAdmin: true },
        { platformAssignments: { some: {} } },
        {
          delegationsTo: {
            some: { active: true, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
          },
        },
      ],
    },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });

  const allowed = await Promise.all(
    candidates.map(async (user) => ({
      user,
      access: await getPlatformAccess(user.id),
    }))
  );
  return allowed
    .filter(({ access }) => hasPlatformPermission(access.permissions, permission))
    .map(({ user }) => user);
}

/**
 * Layout guard for the whole /admin segment. A user may enter with a platform
 * role even when the legacy isSuperAdmin flag is off; page-level guards then
 * check individual permissions.
 */
export async function requirePlatformAdmin(permission?: string) {
  const session = await getSession();
  if (!session) redirect("/login");
  await ensurePlatformRoles(session.user.id);
  const access = await getPlatformAccess(session.user.id);

  if (!access.canAccess) redirect("/dashboard");
  if (permission && !hasPlatformPermission(access.permissions, permission)) {
    redirect(`/admin/dashboard?denied=${encodeURIComponent(permission)}`);
  }
  return { session, access };
}
