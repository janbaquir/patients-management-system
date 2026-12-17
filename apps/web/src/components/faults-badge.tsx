import { ZapIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * Tells reviewers that failures they see are simulated on purpose (CHAOS_* on the API). A popover,
 * not a tooltip: it opens on hover, click and tap, so touch and screen reader users get it too.
 */
export function FaultsBadge() {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-0 md:min-w-0"
      >
        <Badge variant="warning">
          <ZapIcon aria-hidden />
          <span className="sr-only sm:not-sr-only">Simulated faults</span>
        </Badge>
      </PopoverTrigger>
      <PopoverContent className="max-w-64 text-sm">
        The API delays and fails some patient requests on purpose (about 1 in 10), so you can see
        retries, timeouts and optimistic rollback. Sign-in is never affected.
      </PopoverContent>
    </Popover>
  );
}
