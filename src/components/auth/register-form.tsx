"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { isCloudAuthEnabled } from "@/lib/cloud/config";
import { registerWithCloud } from "@/lib/cloud/identity";

const formSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.email("Enter a valid email address."),
    password: z.string().min(8, "Use at least 8 characters.").max(200),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type FormValues = z.infer<typeof formSchema>;

function PasswordInput({
  id,
  autoComplete,
  placeholder,
  registration,
  invalid,
}: {
  id: string;
  autoComplete: string;
  placeholder: string;
  registration: UseFormRegisterReturn;
  invalid: boolean;
}) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
      <Input
        id={id}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className="pl-10 pr-11"
        aria-invalid={invalid}
        {...registration}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-r-xl text-[#7d8ba1] transition hover:text-white"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
  });

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      if (isCloudAuthEnabled()) {
        const { user, sync } = await registerWithCloud(values);
        toast.success(`Welcome, ${user.name.split(" ")[0]}`);
        if (sync?.status === "error") {
          toast.warning("Account created. Your matches will sync when you are back online.");
        }
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      const result = await apiFetch<{ user: { name: string } }>(
        "/api/auth/register",
        {
          method: "POST",
          body: JSON.stringify(values),
        },
      );
      toast.success(`Welcome, ${result.user.name.split(" ")[0]}`);
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <div className="relative">
          <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
          <Input
            id="name"
            autoComplete="name"
            placeholder="Your name"
            className="pl-10"
            aria-invalid={Boolean(errors.name)}
            {...register("name")}
          />
        </div>
        {errors.name ? (
          <p className="text-xs text-[var(--danger)]">{errors.name.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@club.com"
            className="pl-10"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
        </div>
        {errors.email ? (
          <p className="text-xs text-[var(--danger)]">{errors.email.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          registration={register("password")}
          invalid={Boolean(errors.password)}
        />
        {errors.password ? (
          <p className="text-xs text-[var(--danger)]">{errors.password.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <PasswordInput
          id="confirmPassword"
          autoComplete="new-password"
          placeholder="Repeat your password"
          registration={register("confirmPassword")}
          invalid={Boolean(errors.confirmPassword)}
        />
        {errors.confirmPassword ? (
          <p className="text-xs text-[var(--danger)]">
            {errors.confirmPassword.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" /> Creating account…
          </>
        ) : (
          <>
            Create account <ArrowRight />
          </>
        )}
      </Button>

      <p className="text-center text-xs text-[var(--muted)]">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-[var(--primary)] hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
