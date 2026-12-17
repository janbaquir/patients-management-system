import type { Metadata } from 'next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { APP_NAME } from '@/lib/app-name';
import { LoginParam, LoginReason } from '@/lib/routes';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const next = params[LoginParam.Next];
  const expired = params[LoginParam.Reason] === LoginReason.Expired;
  return (
    <main id="main" className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          </CardTitle>
          <CardDescription>{APP_NAME}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {expired && (
            <Alert>
              <AlertTitle>Your session has expired</AlertTitle>
              <AlertDescription>Sign in again to continue where you left off.</AlertDescription>
            </Alert>
          )}
          <LoginForm next={typeof next === 'string' ? next : undefined} />
        </CardContent>
      </Card>
    </main>
  );
}
