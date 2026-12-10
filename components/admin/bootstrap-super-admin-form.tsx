'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ShieldCheck, AlertTriangle, Loader2 } from 'lucide-react';

export function BootstrapSuperAdminForm() {
  const router = useRouter();
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!secret.trim()) {
      setError('Please enter the setup code.');
      return;
    }

    setSubmitting(true);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc('bootstrap_super_admin', {
      p_secret: secret.trim(),
    });

    if (rpcError) {
      setSubmitting(false);
      setError(
        'The setup code was not accepted, or Super Admin has already been set up. Please check the code and try again.'
      );
      return;
    }

    router.push('/super-admin/dashboard');
    router.refresh();
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          Super Admin Setup
        </CardTitle>
        <CardDescription>
          Enter the one-time setup code you were given to claim Super Admin access for your
          account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Alert className="mb-4 border-amber-300 bg-amber-50 text-amber-900">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            This code works once and only while no Super Admin exists. Keep it private — anyone
            with the code and a signed-in account can claim the highest role.
          </AlertDescription>
        </Alert>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bootstrap-secret">Setup code</Label>
            <Input
              id="bootstrap-secret"
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder="Paste your one-time setup code"
              autoComplete="off"
              disabled={submitting}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Claiming Super Admin…
              </>
            ) : (
              'Claim Super Admin'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
