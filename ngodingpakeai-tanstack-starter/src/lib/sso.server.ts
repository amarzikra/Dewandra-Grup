import { createHmac, randomUUID } from "node:crypto";
import { env } from "@/lib/env.server";

const SSO_ISSUER = "dewandra";
const SSO_AUDIENCE = "dewandra-stok";

export type SsoUser = {
  id: string;
  email: string;
  name: string;
  role?: string | null;
};

function getSecret() {
  if (!env.SSO_SHARED_SECRET)
    throw new Error(
      "SSO_SHARED_SECRET is not configured. Add it to .env.local before using SSO.",
    );
  return env.SSO_SHARED_SECRET;
}

export function createSsoToken(user: SsoUser) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role ?? "user",
    iss: SSO_ISSUER,
    aud: SSO_AUDIENCE,
    jti: randomUUID(),
    iat: now,
    exp: now + 60,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}
