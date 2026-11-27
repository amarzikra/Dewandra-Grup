import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db/index.server";
import { activityLogs, stores, user } from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import { auth } from "@/lib/auth.server";
import type { CreateUserInput } from "@/validators/users";

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  storeId: string | null;
  storeSlug: string | null;
  storeName: string | null;
  active: boolean;
  lastLogin: string | null;
};

export type ManagedActivity = {
  id: string;
  action: string;
  text: string;
  time: string;
  icon: string;
  tone: string;
};

export type UsersData = {
  users: ManagedUser[];
  stores: { id: string; slug: string; name: string }[];
  activities: ManagedActivity[];
};

const ACTIVITY_STYLES: Record<string, { icon: string; tone: string }> = {
  "user.create": { icon: "lucide:user-plus", tone: "positive" },
  "user.ban": { icon: "lucide:user-x", tone: "warning" },
  "user.unban": { icon: "lucide:user-check", tone: "positive" },
};

function hasAdminRole(role: string | null | undefined) {
  return Boolean(role?.split(",").includes("admin"));
}

function activityText(action: string, metadata: Record<string, unknown>) {
  const name = typeof metadata.name === "string" ? metadata.name : "Pengguna";
  if (action === "user.create") return `Akun ${name} ditambahkan`;
  if (action === "user.ban") return `Akun ${name} dinonaktifkan`;
  if (action === "user.unban") return `Akun ${name} diaktifkan`;
  return `${name}: ${action}`;
}

async function logUserActivity(
  actorId: string,
  action: string,
  metadata: Record<string, unknown>,
) {
  await db.insert(activityLogs).values({
    userId: actorId,
    action,
    entity: "user",
    metadata,
  });
}

export async function getUsersData(): Promise<UsersData> {
  const [userRows, storeRows, activityRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        storeId: user.storeId,
        storeSlug: stores.slug,
        storeName: stores.name,
        isActive: user.isActive,
        banned: user.banned,
        lastLoginAt: user.lastLoginAt,
      })
      .from(user)
      .leftJoin(stores, eq(user.storeId, stores.id))
      .orderBy(asc(user.name)),
    db
      .select({ id: stores.id, slug: stores.slug, name: stores.name })
      .from(stores)
      .where(eq(stores.isActive, true))
      .orderBy(asc(stores.name)),
    db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        metadata: activityLogs.metadata,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .orderBy(desc(activityLogs.createdAt))
      .limit(20),
  ]);

  return {
    users: userRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role ?? "user",
      storeId: row.storeId,
      storeSlug: row.storeSlug,
      storeName: row.storeName,
      active: row.isActive && !row.banned,
      lastLogin: row.lastLoginAt?.toISOString() ?? null,
    })),
    stores: storeRows,
    activities: activityRows.map((row) => {
      const metadata = row.metadata ?? {};
      const style = ACTIVITY_STYLES[row.action] ?? {
        icon: "lucide:history",
        tone: "neutral",
      };
      return {
        id: row.id,
        action: row.action,
        text: activityText(row.action, metadata),
        time: row.createdAt.toISOString(),
        icon: style.icon,
        tone: style.tone,
      };
    }),
  };
}

export async function createManagedUser(
  actorId: string,
  input: CreateUserInput,
) {
  const created = await auth.api.createUser({
    body: {
      name: input.name,
      email: input.email,
      password: input.password,
      role: input.role,
    },
  });
  await db.transaction(async (tx) => {
    if (input.storeId) {
      await tx
        .update(user)
        .set({ storeId: input.storeId })
        .where(eq(user.id, created.user.id));
    }
    await tx.insert(activityLogs).values({
      userId: actorId,
      action: "user.create",
      entity: "user",
      metadata: {
        name: input.name,
        email: input.email,
        role: input.role,
      },
    });
  });
  return { id: created.user.id, name: created.user.name };
}

export async function setUserActive(
  actorId: string,
  targetId: string,
  active: boolean,
  headers: Headers,
) {
  if (actorId === targetId)
    throw new ApiError(
      400,
      "SELF_CHANGE",
      "Akun sendiri tidak bisa diubah di sini.",
    );

  const [target] = await db
    .select({ name: user.name, role: user.role })
    .from(user)
    .where(eq(user.id, targetId))
    .limit(1);
  if (!target)
    throw new ApiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  if (!active && hasAdminRole(target.role))
    throw new ApiError(
      403,
      "ADMIN_PROTECTED",
      "Akun admin tidak dapat dinonaktifkan dari halaman ini.",
    );

  if (active) {
    await auth.api.unbanUser({ body: { userId: targetId }, headers });
  } else {
    await auth.api.banUser({
      body: { userId: targetId, banReason: "Dinonaktifkan oleh pemilik" },
      headers,
    });
  }
  await logUserActivity(actorId, active ? "user.unban" : "user.ban", {
    name: target.name,
  });
  return { id: targetId, active };
}
