import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ManagedAccount, Project } from '@/shared/types';
import SettingsToggle from '@/modules/settings/SettingsToggle';

type AccountAccess = Pick<ManagedAccount, 'role' | 'allowShell' | 'allowBypass' | 'projectPaths'>;

type AccountAccessFieldsProps = {
  value: AccountAccess;
  onChange: (value: AccountAccess) => void;
  projects: Project[];
};

/** Used by UsersSettingsTab for a new account and by ManagedAccountCard for an existing one: role, projects and the two switches. */
export default function AccountAccessFields({ value, onChange, projects }: AccountAccessFieldsProps) {
  const { t } = useTranslation('settings');

  // A granted folder can have left the project list; it stays visible so it can be taken away.
  const folders = [
    ...projects.map(({ fullPath, displayName }) => ({ path: fullPath, name: displayName })),
    ...value.projectPaths
      .filter((path) => !projects.some(({ fullPath }) => fullPath === path))
      .map((path) => ({ path, name: t('userManagement.projects.notListed') })),
  ];

  const toggleFolder = (path: string) => onChange({
    ...value,
    projectPaths: value.projectPaths.includes(path)
      ? value.projectPaths.filter((granted) => granted !== path)
      : [...value.projectPaths, path],
  });

  return (
    <div className="space-y-4">
      <label className="flex items-center justify-between gap-4 text-sm font-medium text-foreground">
        {t('userManagement.role.label')}
        <select
          value={value.role}
          onChange={(event) => onChange({ ...value, role: event.target.value as AccountAccess['role'] })}
          className="h-9 rounded-md border border-input bg-background pl-2 pr-8 text-sm"
        >
          <option value="member">{t('userManagement.role.member')}</option>
          <option value="admin">{t('userManagement.role.admin')}</option>
        </select>
      </label>

      {value.role === 'admin' ? (
        <p className="text-sm text-muted-foreground">{t('userManagement.role.adminHint')}</p>
      ) : (
        <>
          <fieldset>
            <legend className="text-sm font-medium text-foreground">{t('userManagement.projects.label')}</legend>
            <p className="mb-2 mt-0.5 text-xs text-muted-foreground">{t('userManagement.projects.hint')}</p>
            <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border border-border p-1.5">
              {folders.length === 0 && (
                <p className="px-2 py-1 text-sm text-muted-foreground">{t('userManagement.projects.none')}</p>
              )}
              {folders.map(({ path, name }) => (
                <label key={path} className="flex cursor-pointer items-start gap-2.5 rounded px-2 py-1.5 hover:bg-accent/60">
                  <input
                    type="checkbox"
                    checked={value.projectPaths.includes(path)}
                    onChange={() => toggleFolder(path)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-foreground">{name}</span>
                    <span className="block break-all text-xs text-muted-foreground">{path}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-3">
            {(['allowShell', 'allowBypass'] as const).map((name) => (
              <div key={name} className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">{t(`userManagement.${name}.label`)}</div>
                  <div className="text-xs text-muted-foreground">{t(`userManagement.${name}.hint`)}</div>
                </div>
                <SettingsToggle
                  checked={value[name]}
                  onChange={(checked) => onChange({ ...value, [name]: checked })}
                  ariaLabel={t(`userManagement.${name}.label`)}
                />
              </div>
            ))}
            <p className="flex gap-2 rounded-md border border-orange-200 bg-orange-50 p-2.5 text-xs text-orange-800 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-200">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {t('userManagement.isolationWarning')}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
