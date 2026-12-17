'use client';

import { useActionState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { login, type LoginState } from './actions';

const INITIAL: LoginState = {};

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(login, INITIAL);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {state.message && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="next" value={next ?? ''} />
      <FieldGroup>
        <Field data-invalid={!!state.fieldErrors?.email || undefined}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            required
            defaultValue={state.email}
            aria-invalid={!!state.fieldErrors?.email || undefined}
            aria-describedby={state.fieldErrors?.email ? 'email-error' : undefined}
            className="h-11 text-base md:h-9 md:text-sm"
          />
          {state.fieldErrors?.email && (
            <FieldError id="email-error">{state.fieldErrors.email}</FieldError>
          )}
        </Field>
        <Field data-invalid={!!state.fieldErrors?.password || undefined}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            required
            aria-invalid={!!state.fieldErrors?.password || undefined}
            aria-describedby={state.fieldErrors?.password ? 'password-error' : undefined}
            className="h-11 text-base md:h-9 md:text-sm"
          />
          {state.fieldErrors?.password && (
            <FieldError id="password-error">{state.fieldErrors.password}</FieldError>
          )}
        </Field>
      </FieldGroup>
      <Button type="submit" disabled={pending} className="h-11 md:h-9">
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
