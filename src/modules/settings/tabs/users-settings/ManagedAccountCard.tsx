import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiRequestError } from '@/shared/api';
import type { ManagedAccount, Project } from '@/shared/types';
import { Button, Input } from '@/shared/ui';
import { cn } from '@/shared/utils';
import SettingsCard from '@/modules/settings/SettingsCard';
import AccountAccessFields from '@/modules/settings/tabs/users-settings/AccountAccessFields';

type ManagedAccountCardProps = {
  account: ManagedAccount;
  isOwnAccount: boolean;
  projects: Project[];
  onUpdate: (id: number, changes: Partial<ManagedAccount>) => Promise<void>;
  onResetPassword: (id: number, password: string) => Promise<void>;
};

/** Rendered by UsersSettingsTab for each account: a summary row that unfolds into its access, password and disable controls. */
export default function ManagedAccountCard({ account, isOwnAccount, projects, onUpdate, onResetPassword }: ManagedAccountCardProps) {
  const { t } = useTranslation('settings');
  // Folded by default, so a list of accounts stays readable.
  const [isOpen, setIsOpen] = useState(false);
  // Edits wait for Save: every save ends the account's connections.
  const [draft, setDraft] = useState(account);
  // The replacement password being typed.
  const [password, setPassword] = useState('');
  // Blocks a second request while one is running.
  const [isBusy, setIsBusy] = useState(false);
  // The outcome of the last request, shown under the controls.
  const [message, setMessage] = useState<{ isError: boolean; text: string } | null>(null);

  const perform = async (action: () => Promise<void>, successText: string) => {
    setIsBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ isError: false, text: successText });
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.code : undefined;
      setMessage({
        isError: true,
        text: t(`userManagement.errors.${code}`, { defaultValue: t('userManagement.errors.failed') }),
      });
    } finally {
      setIsBusy(false);
    }
  };

  const saveAccess = () => perform(
    () => onUpdate(account.id, {
      role: draft.role,
      allowShell: draft.allowShell,
      allowBypass: draft.allowBypass,
      projectPaths: draft.projectPaths,
    }),
    t('userManagement.saved'),
  );

  const summary = [
    t(`userManagement.role.${account.role}`),
    ...(account.role === 'member'
      ? [
        t('userManagement.projectCount', { count: account.projectPaths.length }),
        ...(account.allowShell ? [t('userManagement.allowShell.label')] : []),
        ...(account.allowBypass ? [t('userManagement.allowBypass.label')] : []),
      ]
      : []),
  ].join(' · ');

  return (
    <SettingsCard className={cn(!account.isActive && 'opacity-70')}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            <span className="truncate">{account.username}</span>
            {isOwnAccount && <span className="text-xs font-normal text-muted-foreground">{t('userManagement.you')}</span>}
            {!account.isActive && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{t('userManagement.disabled')}</span>
            )}
          </span>
          <span className="block text-xs text-muted-foreground">{summary}</span>
        </span>
        <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} />
      </button>

      {isOpen && (
        <div className="space-y-5 border-t border-border p-4">
          <AccountAccessFields value={draft} onChange={(access) => setDraft({ ...draft, ...access })} projects={projects} />
          <Button size="sm" disabled={isBusy} onClick={() => void saveAccess()}>{t('userManagement.save')}</Button>

          {/* One's own password is changed under My account, which keeps this page signed in. */}
          {!isOwnAccount && (
            <>
              <form
                className="flex flex-wrap items-end gap-2 border-t border-border pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void perform(async () => {
                    await onResetPassword(account.id, password);
                    setPassword('');
                  }, t('userManagement.passwordReset'));
                }}
              >
                <label className="min-w-0 flex-1 text-sm font-medium text-foreground">
                  {t('userManagement.newPassword')}
                  <Input
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="mt-1"
                  />
                </label>
                <Button type="submit" size="sm" variant="outline" disabled={isBusy}>{t('userManagement.resetPassword')}</Button>
              </form>

              <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
                <p className="text-xs text-muted-foreground">{t('userManagement.disableHint')}</p>
                <Button
                  size="sm"
                  variant={account.isActive ? 'destructive' : 'outline'}
                  disabled={isBusy}
                  onClick={() => void perform(
                    () => onUpdate(account.id, { isActive: !account.isActive }),
                    t('userManagement.saved'),
                  )}
                >
                  {account.isActive ? t('userManagement.disable') : t('userManagement.enable')}
                </Button>
              </div>
            </>
          )}

          {message && (
            <p role="status" className={cn('text-sm', message.isError ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400')}>
              {message.text}
            </p>
          )}
        </div>
      )}
    </SettingsCard>
  );
}
