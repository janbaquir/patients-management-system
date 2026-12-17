'use client';

import { Button } from '@/components/ui/button';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main" className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        The page could not be shown. Try again, and quote the reference if it keeps happening.
      </p>
      {error.digest && <p className="font-mono text-xs">Reference: {error.digest}</p>}
      <Button onClick={reset} className="self-start">
        Try again
      </Button>
    </main>
  );
}
