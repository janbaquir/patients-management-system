'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from 'lucide-react';

/**
 * Owned edit: richColors in the app's tokens. Sonner's own palette puts toast text under 4.5:1;
 * the token on a light tint of the popover stays above 5:1 in light and dark mode.
 */
const RICH_COLOR_TOKENS = {
  success: '--success',
  error: '--destructive',
  info: '--info',
  warning: '--warning',
} as const;
const RICH_BG_TINT = '10%';
const RICH_BORDER_TINT = '25%';
const richColorVars = Object.fromEntries(
  Object.entries(RICH_COLOR_TOKENS).flatMap(([type, token]) => [
    [`--${type}-text`, `var(${token})`],
    [`--${type}-bg`, `color-mix(in oklab, var(${token}) ${RICH_BG_TINT}, var(--popover))`],
    [`--${type}-border`, `color-mix(in oklab, var(${token}) ${RICH_BORDER_TINT}, var(--popover))`],
  ]),
);

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          ...richColorVars,
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
          // Owned edit: touch targets below md. Sonner's CSS is unlayered, so these need `!`. The
          // close button keeps its 20 px circle; a hit area 13 px past its padding makes it 44 px.
          actionButton: 'max-md:h-11! max-md:px-3!',
          cancelButton: 'max-md:h-11! max-md:px-3!',
          closeButton: 'max-md:after:absolute max-md:after:-inset-3.25',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
