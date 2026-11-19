import { createServerFn } from "@tanstack/react-start";
import { getInventoryOverview } from "@/services/inventory.service.server";

export const getInventoryOverviewFn = createServerFn({ method: "GET" }).handler(
  () => getInventoryOverview(),
);
