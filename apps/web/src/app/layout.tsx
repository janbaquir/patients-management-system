import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';
import { Providers } from './providers';
import { APP_NAME } from '@/lib/app-name';
import { cn } from '@/lib/utils';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

export const metadata: Metadata = {
  // Page title first, so tabs stay apart: "Patients · Patients Management System".
  title: { template: `%s · ${APP_NAME}`, default: APP_NAME },
  description: 'Manage patient records.',
};

/** --background in light and dark mode (globals.css) as hex: the browser toolbar matches the page. */
const THEME_COLOR = { light: '#ffffff', dark: '#090b0c' } as const;

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn('h-full antialiased', inter.variable, geistMono.variable)}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <Providers>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
