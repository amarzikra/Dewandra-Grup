import { createServerFn } from "@tanstack/react-start";
import {
  getCatalogData,
  getDashboardData,
  getStockData,
} from "@/services/dewandra.service.server";
import { getRiwayatData } from "@/services/riwayat.service.server";
import { getUsersData } from "@/services/users.service.server";
import { scopeFromServerFn } from "@/lib/store-access.server";

export const getCatalogFn = createServerFn({ method: "GET" }).handler(() =>
  getCatalogData(),
);

export const getScopedCatalogFn = createServerFn({ method: "GET" }).handler(
  async () => getCatalogData(await scopeFromServerFn()),
);

export const getDashboardFn = createServerFn({ method: "GET" }).handler(
  async () => getDashboardData(await scopeFromServerFn()),
);

export const getStockFn = createServerFn({ method: "GET" }).handler(async () =>
  getStockData(await scopeFromServerFn()),
);

export const getRiwayatFn = createServerFn({ method: "GET" }).handler(
  async () => getRiwayatData(await scopeFromServerFn()),
);

export const getUsersFn = createServerFn({ method: "GET" }).handler(() =>
  getUsersData(),
);
