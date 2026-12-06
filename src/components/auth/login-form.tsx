"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { isCloudAuthEnabled } from "@/lib/cloud/config";
import { signInWithCloud } from "@/lib/cloud/identity";

const formSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

type FormValues = z.infer<typeof formSchema>;

export function LoginForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      if (isCloudAuthEnabled()) {
        const { user, sync } = await signInWithCloud(values);
        toast.success(`Welcome back, ${user.name.split(" ")[0]}`);
        if (sync?.status === "error") {
          toast.warning("Signed in. Your matches will sync when you are back online.");
        }
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      const result = await apiFetch<{ user: { name: string } }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      });
      toast.success(`Welcome back, ${result.user.name.split(" ")[0]}`);
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="scorer@club.com"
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
        <div className="relative">
          <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            className="pl-10 pr-11"
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-r-xl text-[#7d8ba1] transition hover:text-white"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {errors.password ? (
          <p className="text-xs text-[var(--danger)]">{errors.password.message}</p>
        ) : null}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" /> Signing in…
          </>
        ) : (
          <>
            Enter match control <ArrowRight />
          </>
        )}
      </Button>
      <p className="text-center text-xs text-[var(--muted)]">
        New here?{" "}
        <Link href="/register" className="font-semibold text-[var(--primary)] hover:underline">
          Create an account
        </Link>
      </p>
      <p className="text-center text-[11px] leading-relaxed text-[var(--muted)]">
        Sessions stay on this device. Scoring actions are audited per match.
      </p>
    </form>
  );
}
