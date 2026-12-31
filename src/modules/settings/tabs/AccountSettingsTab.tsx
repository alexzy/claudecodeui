import { LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAccountAccess, useAuth } from '@/modules/auth';
import { ApiRequestError, api, readApiJson } from '@/shared/api';
import { storeAuthToken } from '@/shared/authToken';
import { Button, Input } from '@/shared/ui';
import SettingsCard from '@/modules/settings/SettingsCard';
import SettingsRow from '@/modules/settings/SettingsRow';
import SettingsSection from '@/modules/settings/SettingsSection';

/** Rendered by Settings for the "account" tab: who is signed in, changing the password and signing out. */
export default function AccountSettingsTab() {
  const { t } = useTranslation('settings');
  const { user, logout } = useAuth();
  const { isAdmin } = useAccountAccess();
  // The three password fields, cleared together once the change went through.
  const [passwords, setPasswords] = useState({ current: '', next: '', repeated: '' });
  // Blocks a second submit, which would fail on the password just replaced.
  const [isSaving, setIsSaving] = useState(false);
  // The outcome of the last attempt, shown under the form.
  const [message, setMessage] = useState<{ isError: boolean; text: string } | null>(null);

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (passwords.next !== passwords.repeated) {
      setMessage({ isError: true, text: t('accountSettings.errors.mismatch') });
      return;
    }
    setIsSaving(true);
    setMessage(null);
    try {
      const { token } = await readApiJson<{ token: string }>(
        await api.auth.changePassword(passwords.current, passwords.next),
      );
      // Every token issued before the change stopped working, this page's included.
      storeAuthToken(token);
      setPasswords({ current: '', next: '', repeated: '' });
      setMessage({ isError: false, text: t('accountSettings.passwordChanged') });
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.code : undefined;
      setMessage({
        isError: true,
        text: t(`accountSettings.errors.${code}`, { defaultValue: t('accountSettings.errors.failed') }),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const fields = [
    { name: 'current', autoComplete: 'current-password', minLength: undefined },
    { name: 'next', autoComplete: 'new-password', minLength: 6 },
    { name: 'repeated', autoComplete: 'new-password', minLength: 6 },
  ] as const;

  return (
    <div className="space-y-8">
      <SettingsSection title={t('accountSettings.title')}>
        <SettingsCard>
          <SettingsRow
            label={user?.username ?? ''}
            description={t(`userManagement.role.${isAdmin ? 'admin' : 'member'}`)}
          >
            <Button size="sm" variant="outline" onClick={logout}>
              <LogOut />
              {t('accountSettings.logout')}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('accountSettings.changePassword')} description={t('accountSettings.changePasswordHint')}>
        <SettingsCard className="p-4">
          <form className="max-w-sm space-y-3" onSubmit={(event) => void changePassword(event)}>
            {fields.map(({ name, ...field }) => (
              <label key={name} className="block text-sm font-medium text-foreground">
                {t(`accountSettings.fields.${name}`)}
                <Input
                  {...field}
                  type="password"
                  required
                  value={passwords[name]}
                  onChange={(event) => setPasswords({ ...passwords, [name]: event.target.value })}
                  className="mt-1"
                />
              </label>
            ))}
            <Button type="submit" size="sm" disabled={isSaving}>{t('accountSettings.changePassword')}</Button>
            {message && (
              <p role="status" className={message.isError ? 'text-sm text-red-600 dark:text-red-400' : 'text-sm text-green-700 dark:text-green-400'}>
                {message.text}
              </p>
            )}
          </form>
        </SettingsCard>
      </SettingsSection>
    </div>
  );
}
