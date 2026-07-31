import { createAuthClient } from "better-auth/react";

// No baseURL: the client and the auth handler share an origin, so better-auth
// resolves it from the browser. BETTER_AUTH_URL is server-only (no NEXT_PUBLIC_
// prefix), so passing it here would just be `undefined` at runtime.
export const authClient = createAuthClient();
