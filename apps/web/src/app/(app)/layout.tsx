import { AppHeader } from '@/components/app-header';
import { SessionExpiry } from '@/components/session-expiry';
import { UserMenu } from '@/components/user-menu';
import { getSession } from '@/lib/dal';
import { env } from '@/lib/env';
import { msUntilExpiry } from '@/lib/session';

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  // Display only: each page calls requireSession(), which is what protects it.
  const result = await getSession();
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-3 focus:ring-ring/50"
      >
        Skip to content
      </a>
      <AppHeader showFaults={env().FAULTS_BADGE}>
        {'session' in result && <UserMenu session={result.session} />}
      </AppHeader>
      {'session' in result && <SessionExpiry remainingMs={msUntilExpiry(result.session)} />}
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
        {children}
      </main>
    </>
  );
}
