import { z } from "zod";

// These run in the browser now rather than on a tRPC procedure, so the user
// sees field errors without a roundtrip. better-auth still validates its own
// body server-side; what it can't know is app-level rules like the confirm
// field, which is why the shape lives here.
export const signUpInput = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    email: z.email("Enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    error: "Passwords do not match",
  });

export const signInInput = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export type SignUpValues = z.infer<typeof signUpInput>;
export type SignInValues = z.infer<typeof signInInput>;
