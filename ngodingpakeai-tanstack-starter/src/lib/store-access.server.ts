import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/index.server";
import { user } from "@/db/schema";
import { ApiError } from "@/lib/api-error";
import { getSession } from "@/lib/session.server";

export type StoreScope = {
  isOwner: boolean;
  storeIds: string[] | null;
};

export const ALL_STORES: StoreScope = { isOwner: true, storeIds: null };
export const NO_STORES: StoreScope = { isOwner: false, storeIds: [] };

function isOwnerRole(role: string | null | undefined) {
  return Boolean(role?.split(",").includes("admin"));
}

export async function resolveStoreScope(
  userId: string | null,
  role?: string | null,
): Promise<StoreScope> {
  if (!userId) return NO_STORES;
  if (isOwnerRole(role)) return ALL_STORES;
  const [row] = await db
    .select({ storeId: user.storeId })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row?.storeId) return NO_STORES;
  return { isOwner: false, storeIds: [row.storeId] };
}

export async function scopeFromHeaders(headers: Headers): Promise<StoreScope> {
  const session = await getSession(headers);
  return resolveStoreScope(
    session?.user.id ?? null,
    session?.user.role as string | null | undefined,
  );
}

export async function scopeFromServerFn(): Promise<StoreScope> {
  return scopeFromHeaders(getRequestHeaders() as unknown as Headers);
}

export function assertStoreAllowed(scope: StoreScope, storeId: string) {
  if (scope.storeIds === null) return;
  if (!scope.storeIds.includes(storeId))
    throw new ApiError(
      403,
      "FORBIDDEN_STORE",
      "Toko ini tidak dapat diakses oleh akun Anda.",
    );
}
