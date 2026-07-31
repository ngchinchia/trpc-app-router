"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { authClient } from "@/app/lib/auth-client";
import { signInInput, type SignInValues } from "./schemas";

type FieldErrors = Partial<Record<keyof SignInValues, string[]>>;

export function SignInForm() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    const parsed = signInInput.safeParse({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });

    if (!parsed.success) {
      setFieldErrors(z.flattenError(parsed.error).fieldErrors);
      setMessage(null);
      return;
    }

    setFieldErrors({});
    setMessage(null);
    setPending(true);

    // Goes to /api/auth/sign-in/email, so better-auth's router applies its rate
    // limit and origin check and sets the session cookie on its own response.
    const { error } = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      setPending(false);
      // Deliberately generic upstream — it does not say which field was wrong.
      setMessage(error.message ?? "Could not sign in. Please try again.");
      return;
    }

    // Whatever was cached belongs to the previous visitor.
    queryClient.clear();
    router.push("/");
    // The gate on / reads the cookie server-side.
    router.refresh();
    // Left pending so the button stays disabled while the navigation settles.
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          Welcome back. Enter your credentials to continue.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!fieldErrors.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                aria-invalid={!!fieldErrors.email}
                disabled={pending}
              />
              <FieldError>{fieldErrors.email?.[0]}</FieldError>
            </Field>

            <Field data-invalid={!!fieldErrors.password}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!fieldErrors.password}
                disabled={pending}
              />
              <FieldError>{fieldErrors.password?.[0]}</FieldError>
            </Field>

            {message ? (
              <FieldError aria-live="polite">{message}</FieldError>
            ) : null}

            <Field>
              <Button type="submit" disabled={pending}>
                {pending ? "Signing in…" : "Sign in"}
              </Button>
              <FieldDescription className="text-center">
                Don&apos;t have an account? <Link href="/sign-up">Sign up</Link>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
