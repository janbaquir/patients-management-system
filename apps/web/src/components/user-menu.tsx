import { Role } from '@pms/contracts';
import { SignOutButton } from '@/components/sign-out-button';
import { Badge } from '@/components/ui/badge';
import type { Session } from '@/lib/session';

const ROLE_LABEL: Record<Role, string> = { [Role.Admin]: 'Admin', [Role.User]: 'View only' };

export function UserMenu({ session }: { session: Session }) {
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <span className="hidden text-sm text-muted-foreground sm:inline">{session.email}</span>
      <Badge variant={session.role === Role.Admin ? 'info' : 'secondary'}>
        {ROLE_LABEL[session.role]}
      </Badge>
      <SignOutButton />
    </div>
  );
}
