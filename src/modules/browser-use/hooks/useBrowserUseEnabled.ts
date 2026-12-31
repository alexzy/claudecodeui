import { useCallback, useEffect, useState } from 'react';

import { useAccountAccess } from '@/modules/auth';
import { api } from '@/shared/api';

/** Tracks whether the Browser Use workspace is enabled in server settings. */
export function useBrowserUseEnabled() {
  const { isAdmin } = useAccountAccess();
  const [browserUseEnabled, setBrowserUseEnabled] = useState(false);

  const loadBrowserUseSettings = useCallback(async () => {
    if (!isAdmin) {
      setBrowserUseEnabled(false);
      return;
    }
    try {
      const response = await api.browserUse.settings();
      const data = await response.json();
      setBrowserUseEnabled(Boolean(
        response.ok
        && data?.success !== false
        && data?.data?.settings?.enabled,
      ));
    } catch {
      setBrowserUseEnabled(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadBrowserUseSettings();
    window.addEventListener('browserUseSettingsChanged', loadBrowserUseSettings);
    return () => window.removeEventListener('browserUseSettingsChanged', loadBrowserUseSettings);
  }, [loadBrowserUseSettings]);

  return browserUseEnabled;
}
