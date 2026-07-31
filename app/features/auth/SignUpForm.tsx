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
import { signUpInput, type SignUpValues } from "./schemas";

type FieldErrors = Partial<Record<keyof SignUpValues, string[]>>;

export function SignUpForm() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    const parsed = signUpInput.safeParse({
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      confirmPassword: String(data.get("confirmPassword") ?? ""),
    });

    if (!parsed.success) {
      setFieldErrors(z.flattenError(parsed.error).fieldErrors);
      setMessage(null);
      return;
    }

    setFieldErrors({});
    setMessage(null);
    setPending(true);

    // confirmPassword is ours, not part of better-auth's body schema.
    const { error } = await authClient.signUp.email({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      setPending(false);
      setMessage(error.message ?? "Could not create account. Please try again.");
      return;
    }

    queryClient.clear();
    router.push("/");
    router.refresh();
    // Left pending so the button stays disabled while the navigation settles.
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Create an account</CardTitle>
        <CardDescription>
          Enter your details below to get started.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!fieldErrors.name}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                id="name"
                name="name"
                autoComplete="name"
                placeholder="Ada Lovelace"
                aria-invalid={!!fieldErrors.name}
                disabled={pending}
              />
              <FieldError>{fieldErrors.name?.[0]}</FieldError>
            </Field>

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
                autoComplete="new-password"
                aria-invalid={!!fieldErrors.password}
                disabled={pending}
              />
              <FieldDescription>At least 8 characters.</FieldDescription>
              <FieldError>{fieldErrors.password?.[0]}</FieldError>
            </Field>

            <Field data-invalid={!!fieldErrors.confirmPassword}>
              <FieldLabel htmlFor="confirmPassword">
                Confirm password
              </FieldLabel>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!fieldErrors.confirmPassword}
                disabled={pending}
              />
              <FieldError>{fieldErrors.confirmPassword?.[0]}</FieldError>
            </Field>

            {message ? (
              <FieldError aria-live="polite">{message}</FieldError>
            ) : null}

            <Field>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating account…" : "Create account"}
              </Button>
              <FieldDescription className="text-center">
                Already have an account? <Link href="/sign-in">Sign in</Link>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
