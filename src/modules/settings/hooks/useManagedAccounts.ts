import { useCallback, useEffect, useState } from 'react';

import { api, readApiJson } from '@/shared/api';
import type { ManagedAccount, Project } from '@/shared/types';

type AccountResponse = { data: { account: ManagedAccount } };

/** Used by UsersSettingsTab: the accounts, the projects they can be given, and the calls that change them. Failed calls throw. */
export function useManagedAccounts() {
  // Null until the server has answered, so an empty list is never shown while loading.
  const [accounts, setAccounts] = useState<ManagedAccount[] | null>(null);
  // Offered in every account's checklist, so it is fetched once here.
  const [projects, setProjects] = useState<Project[]>([]);
  // Shown in place of the list, which would otherwise look like it loads forever.
  const [hasLoadFailed, setHasLoadFailed] = useState(false);

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const [accountsResponse, projectsResponse] = await Promise.all([api.accounts.list(), api.projects()]);
        const { data } = await readApiJson<{ data: { accounts: ManagedAccount[] } }>(accountsResponse);
        const loadedProjects = await readApiJson<Project[]>(projectsResponse);
        if (!isMounted) return;
        setAccounts(data.accounts);
        setProjects(loadedProjects);
      } catch (error) {
        console.error('Error loading accounts:', error);
        if (isMounted) setHasLoadFailed(true);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  const createAccount = useCallback(async (account: Parameters<typeof api.accounts.create>[0]) => {
    const { data } = await readApiJson<AccountResponse>(await api.accounts.create(account));
    setAccounts((current) => [...(current ?? []), data.account]);
  }, []);

  const updateAccount = useCallback(async (id: number, changes: Partial<ManagedAccount>) => {
    const { data } = await readApiJson<AccountResponse>(await api.accounts.update(id, changes));
    setAccounts((current) => (current ?? []).map((account) => (account.id === id ? data.account : account)));
  }, []);

  const resetPassword = useCallback(async (id: number, password: string) => {
    const response = await api.accounts.resetPassword(id, password);
    // Success has no body to read.
    if (!response.ok) await readApiJson(response);
  }, []);

  return { accounts, projects, hasLoadFailed, createAccount, updateAccount, resetPassword };
}
