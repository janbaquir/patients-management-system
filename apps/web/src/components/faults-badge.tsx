import { ZapIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Tells reviewers that failures they see are simulated on purpose (CHAOS_* on the API). */
export function FaultsBadge() {
  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="warning" tabIndex={0} />}>
        <ZapIcon aria-hidden />
        <span className="sr-only sm:not-sr-only">Simulated faults</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        The API delays and fails some patient requests on purpose (about 1 in 10), so you can see
        retries, timeouts and optimistic rollback. Sign-in is never affected.
      </TooltipContent>
    </Tooltip>
  );
}
