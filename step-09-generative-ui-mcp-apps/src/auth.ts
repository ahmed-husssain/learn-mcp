import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { D1Dialect } from "kysely-d1";

/**
 * Creates a Better Auth instance per request using Cloudflare D1 (`env.DB`),
 * the `organization()` plugin for multi-tenant companies & roles, and `@better-auth/mcp`
 * for OAuth 2.1 authorization on `/mcp`.
 */
export function createAuth(env: Env, requestOrigin: string) {
  const baseURL = (env.BETTER_AUTH_URL || requestOrigin).trim();
  const secret = env.BETTER_AUTH_SECRET?.trim();

  return betterAuth({
    secret,
    baseURL,
    database: {
      dialect: new D1Dialect({ database: env.DB }),
      type: "sqlite",
    },
    emailAndPassword: {
      enabled: true,
    },
    plugins: [
      jwt(),
      organization(),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        resource: `${baseURL}/mcp`,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
    ],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
