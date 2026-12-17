import Link from 'next/link';
import type { ReactNode } from 'react';
import { FaultsBadge } from '@/components/faults-badge';
import { ThemeMenu } from '@/components/theme-menu';
import { APP_NAME } from '@/lib/app-name';
import { AppRoute } from '@/lib/routes';

export function AppHeader({ showFaults, children }: { showFaults: boolean; children?: ReactNode }) {
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 md:px-6">
        <Link
          href={AppRoute.Patients}
          className="inline-flex h-11 items-center font-semibold tracking-tight md:h-auto"
        >
          <span className="lg:hidden">Patients</span>
          <span className="hidden lg:inline">{APP_NAME}</span>
        </Link>
        {showFaults && <FaultsBadge />}
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {children}
          <ThemeMenu />
        </div>
      </div>
    </header>
  );
}
