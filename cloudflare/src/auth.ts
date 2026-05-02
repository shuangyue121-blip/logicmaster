import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Context, MiddlewareHandler } from "hono";

export type Env = {
  DB: D1Database;
  CLERK_ISSUER: string;
  CLERK_JWKS_URL: string;
};

type Variables = {
  userId: string;
};

let jwksCache: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedJwksUrl = "";

function getBearerToken(header?: string | null) {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return null;
  return token;
}

function getJwks(url: string) {
  if (jwksCache && cachedJwksUrl === url) return jwksCache;
  jwksCache = createRemoteJWKSet(new URL(url));
  cachedJwksUrl = url;
  return jwksCache;
}

export const requireAuth: MiddlewareHandler<{ Bindings: Env; Variables: Variables }> = async (c, next) => {
  const token = getBearerToken(c.req.header("authorization"));
  if (!token) {
    return c.json({ error: "missing bearer token" }, 401);
  }

  try {
    const jwks = getJwks(c.env.CLERK_JWKS_URL);
    const { payload } = await jwtVerify(token, jwks, {
      issuer: c.env.CLERK_ISSUER,
    });
    const userId = payload.sub;
    if (!userId) return c.json({ error: "invalid token subject" }, 401);
    c.set("userId", userId);
    await next();
  } catch {
    return c.json({ error: "invalid token" }, 401);
  }
};

export function getUserId(c: Context<{ Bindings: Env; Variables: Variables }>) {
  return c.get("userId");
}
