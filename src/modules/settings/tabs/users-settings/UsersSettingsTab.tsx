import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/modules/auth';
import { ApiRequestError } from '@/shared/api';
import type { ManagedAccount } from '@/shared/types';
import { Button, Input } from '@/shared/ui';
import SettingsCard from '@/modules/settings/SettingsCard';
import SettingsSection from '@/modules/settings/SettingsSection';
import { useManagedAccounts } from '@/modules/settings/hooks/useManagedAccounts';
import AccountAccessFields from '@/modules/settings/tabs/users-settings/AccountAccessFields';
import ManagedAccountCard from '@/modules/settings/tabs/users-settings/ManagedAccountCard';

type NewAccount = { username: string; password: string }
  & Pick<ManagedAccount, 'role' | 'allowShell' | 'allowBypass' | 'projectPaths'>;

const BLANK_ACCOUNT: NewAccount = {
  username: '', password: '', role: 'member', allowShell: false, allowBypass: false, projectPaths: [],
};

/** Rendered by Settings for the "users" tab, which only administrators have: lists, creates and changes accounts. */
export default function UsersSettingsTab() {
  const { t } = useTranslation('settings');
  const { user } = useAuth();
  const { accounts, projects, hasLoadFailed, createAccount, updateAccount, resetPassword } = useManagedAccounts();
  // The account being filled in; null while the form is closed.
  const [draft, setDraft] = useState<NewAccount | null>(null);
  // Blocks a second submit, which would report the name as taken.
  const [isCreating, setIsCreating] = useState(false);
  // Why the last attempt to create an account failed.
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    setIsCreating(true);
    setError(null);
    try {
      await createAccount(draft);
      setDraft(null);
    } catch (caught) {
      const code = caught instanceof ApiRequestError ? caught.code : undefined;
      setError(t(`userManagement.errors.${code}`, { defaultValue: t('userManagement.errors.failed') }));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <SettingsSection title={t('userManagement.title')} description={t('userManagement.description')}>
      {draft ? (
        <SettingsCard className="p-4">
          <form className="space-y-4" onSubmit={(event) => void submit(event)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-foreground">
                {t('userManagement.username')}
                <Input
                  autoFocus
                  autoComplete="off"
                  minLength={3}
                  required
                  value={draft.username}
                  onChange={(event) => setDraft({ ...draft, username: event.target.value })}
                  className="mt-1"
                />
              </label>
              <label className="text-sm font-medium text-foreground">
                {t('userManagement.password')}
                <Input
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={draft.password}
                  onChange={(event) => setDraft({ ...draft, password: event.target.value })}
                  className="mt-1"
                />
              </label>
            </div>
            <AccountAccessFields value={draft} onChange={(access) => setDraft({ ...draft, ...access })} projects={projects} />
            {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={isCreating}>{t('userManagement.create')}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(null); setError(null); }}>
                {t('userManagement.cancel')}
              </Button>
            </div>
          </form>
        </SettingsCard>
      ) : (
        <Button size="sm" onClick={() => setDraft(BLANK_ACCOUNT)}>
          <UserPlus />
          {t('userManagement.newAccount')}
        </Button>
      )}

      {hasLoadFailed && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('userManagement.loadFailed')}</p>}
      {accounts?.map((account) => (
        <ManagedAccountCard
          key={account.id}
          account={account}
          isOwnAccount={account.id === Number(user?.id)}
          projects={projects}
          onUpdate={updateAccount}
          onResetPassword={resetPassword}
        />
      ))}
    </SettingsSection>
  );
}
