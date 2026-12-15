import { createServerFn } from "@tanstack/react-start";
import { scopeFromServerFn } from "@/lib/store-access.server";
import { getManagedProducts } from "@/services/products.service.server";
import { getCalibrationData } from "@/services/recognition.service.server";

export const getManagedProductsFn = createServerFn({ method: "GET" }).handler(
  () => getManagedProducts(),
);

export const getCalibrationDataFn = createServerFn({ method: "GET" }).handler(
  async () => getCalibrationData(await scopeFromServerFn()),
);
