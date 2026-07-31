"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/app/components/ui/button";
import { authClient } from "@/app/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  async function onSignOut() {
    setPending(true);

    // Going through /api/auth/sign-out means the router's origin check applies
    // here too — calling auth.api.signOut() server-side skips it, since that
    // endpoint carries no middleware of its own.
    await authClient.signOut();

    // Drop this user's cached todos before leaving, so they can't flash back on
    // a later render or for whoever signs in next. Runs even if the request
    // failed: the local session is over either way.
    queryClient.clear();
    router.push("/sign-in");
    // The gate on / reads the cookie server-side, so the RSC tree has to be
    // refetched for the redirect to take effect.
    router.refresh();
  }

  return (
    <Button variant="ghost" size="sm" onClick={onSignOut} disabled={pending}>
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
