"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import {
  ALL_PERMISSION_KEYS,
  hasPlatformPermission,
  parsePlatformPermissions,
  requirePlatformAdmin,
} from "@/lib/platform-access";

type Tab = "members" | "roles" | "delegations";

function text(formData: FormData, key: string, max = 500) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function fail(message: string, tab: Tab): never {
  redirect(`/admin/team?tab=${tab}&error=${encodeURIComponent(message)}`);
}

function done(message: string, tab: Tab): never {
  revalidatePath("/admin/team");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/logs");
  redirect(`/admin/team?tab=${tab}&saved=${encodeURIComponent(message)}`);
}

function permissionKeys(formData: FormData) {
  const requested = formData
    .getAll("permissions")
    .map((value) => String(value).trim())
    .filter((key) => ALL_PERMISSION_KEYS.includes(key));
  return Array.from(new Set(requested));
}

function roleKey(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function dateValue(formData: FormData, key: string, label: string, tab: Tab) {
  const raw = text(formData, key, 40);
  const parsed = new Date(raw);
  if (!raw || Number.isNaN(parsed.getTime())) fail(`${label} is required`, tab);
  return parsed;
}

function refreshTeam() {
  revalidatePath("/admin/team");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/logs");
}

export async function assignPlatformRoleAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.team.manage");
  const userId = text(formData, "userId", 100);
  const roleId = text(formData, "roleId", 100);
  if (!userId || !roleId) fail("Choose a person and a role", "members");

  const [user, role] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } }),
    db.platformRole.findUnique({
      where: { id: roleId },
      select: { id: true, name: true, key: true, permissions: true },
    }),
  ]);
  if (!user || !role) fail("Person or role not found", "members");
  if (role.key === "PLATFORM_OWNER" && !access.isSuperAdmin) {
    fail("Only a platform owner can assign the owner role", "members");
  }
  if (!access.isSuperAdmin) {
    const rolePermissions = parsePlatformPermissions(role.permissions);
    if (
      rolePermissions.includes("*") ||
      rolePermissions.some((permission) => !hasPlatformPermission(access.permissions, permission))
    ) {
      fail("You can only assign roles whose permissions you already have", "members");
    }
  }

  await db.platformRoleAssignment.upsert({
    where: { userId_roleId: { userId, roleId } },
    create: { userId, roleId, createdById: session.user.id },
    update: {},
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_role.assigned",
    target: user.email,
    meta: { role: role.name },
  });
  done(`${role.name} assigned to ${user.name}`, "members");
}

export async function removePlatformRoleAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.team.manage");
  const assignmentId = text(formData, "assignmentId", 100);
  const assignment = await db.platformRoleAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      user: { select: { name: true, email: true } },
      role: { select: { name: true, key: true } },
    },
  });
  if (!assignment) fail("Assignment not found", "members");
  if (assignment.role.key === "PLATFORM_OWNER" && !access.isSuperAdmin) {
    fail("Only a platform owner can change the owner role", "members");
  }
  if (assignment.role.key === "PLATFORM_OWNER" && assignment.userId === session.user.id) {
    fail("You cannot remove your own platform owner role", "members");
  }

  await db.platformRoleAssignment.delete({ where: { id: assignmentId } });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_role.removed",
    target: assignment.user.email,
    meta: { role: assignment.role.name },
  });
  done(`${assignment.role.name} removed from ${assignment.user.name}`, "members");
}

export async function createPlatformRoleAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.roles.manage");
  const name = text(formData, "name", 60);
  const description = text(formData, "description", 300);
  const key = roleKey(text(formData, "key", 60) || name);
  if (!name || !key) fail("Name and key are required", "roles");
  if (key === "PLATFORM_OWNER") fail("That role key is reserved", "roles");

  const permissions = permissionKeys(formData);
  if (!access.isSuperAdmin && permissions.includes("*")) {
    fail("Only a platform owner can grant every permission", "roles");
  }
  if (!access.isSuperAdmin && permissions.some((p) => !hasPlatformPermission(access.permissions, p))) {
    fail("You can only grant permissions you already have", "roles");
  }

  const existing = await db.platformRole.findUnique({ where: { key }, select: { id: true } });
  if (existing) fail("A role with that key already exists", "roles");

  const role = await db.platformRole.create({
    data: {
      key,
      name,
      description: description || null,
      permissions: JSON.stringify(permissions),
      createdById: session.user.id,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_role.created",
    target: role.key,
    meta: { name: role.name, permissions: parsePlatformPermissions(role.permissions) },
  });
  done(`Role ${role.name} created`, "roles");
}

export async function updatePlatformRoleAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.roles.manage");
  const roleId = text(formData, "roleId", 100);
  const name = text(formData, "name", 60);
  const description = text(formData, "description", 300);
  if (!roleId || !name) fail("Role and name are required", "roles");

  const role = await db.platformRole.findUnique({ where: { id: roleId } });
  if (!role) fail("Role not found", "roles");
  if (role.key === "PLATFORM_OWNER") fail("The platform owner role cannot be edited", "roles");
  if (role.isSystem && !access.isSuperAdmin) {
    fail("System roles can only be changed by a platform owner", "roles");
  }

  const permissions = permissionKeys(formData);
  if (!access.isSuperAdmin && permissions.includes("*")) {
    fail("Only a platform owner can grant every permission", "roles");
  }
  if (!access.isSuperAdmin && permissions.some((p) => !hasPlatformPermission(access.permissions, p))) {
    fail("You can only grant permissions you already have", "roles");
  }

  await db.platformRole.update({
    where: { id: roleId },
    data: {
      name,
      description: description || null,
      permissions: JSON.stringify(permissions),
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_role.updated",
    target: role.key,
    meta: { name, permissions },
  });
  done(`Role ${name} updated`, "roles");
}

export async function deletePlatformRoleAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.roles.manage");
  const roleId = text(formData, "roleId", 100);
  const role = await db.platformRole.findUnique({
    where: { id: roleId },
    include: { _count: { select: { assignments: true, delegations: true } } },
  });
  if (!role) fail("Role not found", "roles");
  if (role.isSystem) fail("System roles cannot be deleted", "roles");
  if (role._count.assignments > 0 || role._count.delegations > 0) {
    fail("Remove this role from people and cover assignments before deleting it", "roles");
  }

  await db.platformRole.delete({ where: { id: roleId } });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_role.deleted",
    target: role.key,
    meta: { name: role.name },
  });
  done(`Role ${role.name} deleted`, "roles");
}

export async function createPlatformDelegationAction(formData: FormData) {
  const { session, access } = await requirePlatformAdmin("platform.delegations.manage");
  const fromUserId = text(formData, "fromUserId", 100);
  const toUserId = text(formData, "toUserId", 100);
  const roleId = text(formData, "roleId", 100);
  const reason = text(formData, "reason", 200);
  if (!fromUserId || !toUserId || !roleId) fail("Choose a person, a stand-in and a role", "delegations");
  if (fromUserId === toUserId) fail("The stand-in must be a different person", "delegations");

  const startsAt = dateValue(formData, "startsAt", "Start date", "delegations");
  const endsAt = dateValue(formData, "endsAt", "End date", "delegations");
  if (endsAt <= startsAt) fail("End date must be after the start date", "delegations");

  const [fromUser, toUser, role] = await Promise.all([
    db.user.findUnique({ where: { id: fromUserId }, select: { id: true, name: true, email: true } }),
    db.user.findUnique({ where: { id: toUserId }, select: { id: true, name: true, email: true } }),
    db.platformRole.findUnique({
      where: { id: roleId },
      select: { id: true, name: true, permissions: true },
    }),
  ]);
  if (!fromUser || !toUser || !role) fail("Person, stand-in or role not found", "delegations");
  if (!access.isSuperAdmin) {
    const ownsRole = await db.platformRoleAssignment.findFirst({
      where: { userId: fromUserId, roleId },
      select: { id: true },
    });
    if (!ownsRole) fail(`${fromUser.name} does not hold ${role.name}`, "delegations");
    const rolePermissions = parsePlatformPermissions(role.permissions);
    if (
      rolePermissions.includes("*") ||
      rolePermissions.some((permission) => !hasPlatformPermission(access.permissions, permission))
    ) {
      fail("You cannot cover a role with permissions you do not have", "delegations");
    }
  }

  const delegation = await db.platformDelegation.create({
    data: {
      fromUserId,
      toUserId,
      roleId,
      startsAt,
      endsAt,
      reason: reason || null,
      createdById: session.user.id,
    },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_delegation.created",
    target: delegation.id,
    meta: {
      role: role.name,
      from: fromUser.email,
      to: toUser.email,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    },
  });
  done(`${role.name} cover scheduled for ${toUser.name}`, "delegations");
}

export async function revokePlatformDelegationAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.delegations.manage");
  const delegationId = text(formData, "delegationId", 100);
  const delegation = await db.platformDelegation.findUnique({
    where: { id: delegationId },
    select: { id: true, active: true },
  });
  if (!delegation) fail("Cover assignment not found", "delegations");

  await db.platformDelegation.update({
    where: { id: delegationId },
    data: { active: false },
  });
  await audit({
    actorId: session.user.id,
    action: "admin.platform_delegation.revoked",
    target: delegationId,
  });
  refreshTeam();
  redirect("/admin/team?tab=delegations&saved=Cover+assignment+revoked");
}

export async function deletePlatformDelegationAction(formData: FormData) {
  const { session } = await requirePlatformAdmin("platform.delegations.manage");
  const delegationId = text(formData, "delegationId", 100);
  await db.platformDelegation.delete({ where: { id: delegationId } }).catch(() => null);
  await audit({
    actorId: session.user.id,
    action: "admin.platform_delegation.deleted",
    target: delegationId,
  });
  done("Cover assignment deleted", "delegations");
}
