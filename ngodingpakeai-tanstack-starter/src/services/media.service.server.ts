import { readFile } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { productImageDirectory } from "@/lib/env.server";

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function readProductImage(fileName: string) {
  const safeName = basename(fileName);
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(safeName)) return null;
  try {
    const data = await readFile(
      resolve(productImageDirectory(), safeName),
    );
    return {
      data,
      contentType:
        CONTENT_TYPES[extname(safeName).toLowerCase()] ??
        "application/octet-stream",
    };
  } catch {
    return null;
  }
}
