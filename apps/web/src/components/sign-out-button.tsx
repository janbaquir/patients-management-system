'use client';

import { useQueryClient } from '@tanstack/react-query';
import { LogOutIcon } from 'lucide-react';
import { logout } from '@/app/login/actions';
import { Button } from '@/components/ui/button';

/** Drops every cached patient first, then the server action clears the cookie. */
export function SignOutButton() {
  const queryClient = useQueryClient();
  return (
    <form action={logout}>
      <Button
        type="submit"
        variant="ghost"
        className="h-11 min-w-11 md:h-9"
        onClick={() => queryClient.clear()}
      >
        <LogOutIcon aria-hidden />
        <span className="sr-only sm:not-sr-only">Sign out</span>
      </Button>
    </form>
  );
}
