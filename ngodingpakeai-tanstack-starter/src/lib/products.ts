import { createServerFn } from "@tanstack/react-start";
import { getManagedProducts } from "@/services/products.service.server";

export const getManagedProductsFn = createServerFn({ method: "GET" }).handler(
  () => getManagedProducts(),
);
