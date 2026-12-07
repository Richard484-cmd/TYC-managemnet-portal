'use client';

import { useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/browser';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ROLE_LABELS, type RoleAssignment } from '@/lib/auth/constants';
import { AlertCircle, CheckCircle2, Loader2, UserCog } from 'lucide-react';

interface ProfileSettingsFormProps {
  initialEmail: string;
  initialFullName: string;
  fallbackRoles: RoleAssignment[];
  loadError: boolean;
}

export function ProfileSettingsForm({
  initialEmail,
  initialFullName,
  fallbackRoles,
  loadError,
}: ProfileSettingsFormProps) {
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [fullName, setFullName] = useState(initialFullName);
  const [email, setEmail] = useState(initialEmail);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  function initClient() {
    if (supabase) return supabase;
    try {
      const client = createClient();
      setSupabase(client);
      return client;
    } catch {
      return null;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = initClient();
    if (!client) {
      setError('Your session has expired. Please sign in again.');
      return;
    }

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError('Please enter your full name.');
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);
    setEmailNotice(null);

    try {
      const { data: { user } } = await client.auth.getUser();
      if (!user) {
        setError('Your session has expired. Please sign in again.');
        setSaving(false);
        return;
      }

      if (trimmedEmail !== user.email?.toLowerCase()) {
        const { error: emailError } = await client.auth.updateUser({ email: trimmedEmail });
        if (emailError) {
          setError(
            emailError.message.toLowerCase().includes('already')
              ? 'An account with this email already exists.'
              : 'We could not update your email address. Please try again.'
          );
          setSaving(false);
          return;
        }
        setEmailNotice('A confirmation link has been sent to your new email address. Your email updates after you confirm it.');
      }

      const { error: profileError } = await client
        .from('profiles')
        .update({ full_name: trimmedName, email: trimmedEmail })
        .eq('id', user.id);

      if (profileError) {
        setError('We could not save your profile. Please try again.');
        setSaving(false);
        return;
      }

      const { error: userError } = await client
        .from('users')
        .update({ display_name: trimmedName, email: trimmedEmail })
        .eq('id', user.id);

      if (userError) {
        console.error('Unable to update companion profile:', userError.message);
      }

      setSaved(true);
    } catch (saveError) {
      console.error('Unable to save profile:', saveError);
      setError('We could not save your profile. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      {loadError && (
        <Card>
          <CardContent className="flex items-start gap-2 p-4 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your saved profile could not be loaded, so the form is showing your account details
              instead. Any changes you save will still be applied.
            </span>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-primary" />
            Personal Details
          </CardTitle>
          <CardDescription>
            Your name and email are used across your account, including sign-in.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {saved && !error && (
              <div className="flex items-start gap-2 rounded-md bg-green-50 p-3 text-sm text-green-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Your profile has been updated.</span>
              </div>
            )}
            {emailNotice && (
              <div className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{emailNotice}</span>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="full-name">Full Name</Label>
              <Input
                id="full-name"
                type="text"
                placeholder="e.g. John Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
                className="rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="rounded-lg"
              />
              <p className="text-xs text-muted-foreground">
                Changing your email sends a confirmation link to the new address. Sign-in keeps
                working with the current email until you confirm.
              </p>
            </div>
            <Button
              type="submit"
              disabled={saving || !supabase}
              className="bg-[var(--brand-navy-800)] text-white hover:bg-[var(--brand-navy-900)]"
            >
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>

      {fallbackRoles.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your Roles</CardTitle>
            <CardDescription>Roles assigned to your account</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {fallbackRoles.map((role) => (
                <Badge key={role.id} variant="secondary">
                  {ROLE_LABELS[role.role_key] ?? role.role_key.replace(/_/g, ' ')}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
