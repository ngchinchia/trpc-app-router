import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { dash } from "@better-auth/infra";
import { Pool } from "pg";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  database: new Pool({
    connectionString: process.env.DATABASE_URL,
  }),
  emailAndPassword: {
    enabled: true,
  },
  session: {
    // Serves getSession from a signed `better-auth.session_data` cookie instead
    // of querying Postgres on every request. The cost is revocation lag: a
    // session revoked server-side (or on another device) stays usable until the
    // cookie expires, because the server can't clear a cookie it isn't
    // answering. Signing out on this device is unaffected — that clears the
    // cookie directly. For anything that must see live state, pass
    // `query: { disableCookieCache: true }` on that specific call.
    cookieCache: {
      enabled: true,
      maxAge: 300,
    },
  },
  plugins: [dash(),nextCookies()], // ensure nextCookies is last
});
