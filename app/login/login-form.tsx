"use client";

import { useActionState, useState } from "react";
import { authenticate, type AuthState } from "./actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(authenticate, {});
  const [email, setEmail] = useState("");

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <Input name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password" hint="8+ characters">
        <Input name="password" type="password" required minLength={8} autoComplete="current-password" />
      </Field>
      {state.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-emerald-300">{state.message}</p>}
      <div className="flex gap-3">
        <Button type="submit" name="intent" value="signin" disabled={pending} className="flex-1">
          Sign in
        </Button>
        <Button type="submit" name="intent" value="signup" variant="outline" disabled={pending} className="flex-1">
          Create account
        </Button>
      </div>
    </form>
  );
}
