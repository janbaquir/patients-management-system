import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { AppRoute } from '@/lib/routes';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted-foreground">The page you asked for does not exist.</p>
      <Link href={AppRoute.Patients} className={buttonVariants({ className: 'self-start' })}>
        Go to patients
      </Link>
    </main>
  );
}
