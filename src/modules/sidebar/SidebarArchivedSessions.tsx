import { RotateCcw, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';

import type { ArchivedSessionListItem } from '@/shared/types';
import { LLMProviderLogo } from '@/shared/ui';
import { formatCompactAge } from '@/modules/sidebar/utils/sidebarProjectFormatting';

type SidebarArchivedSessionsProps = {
  sessions: ArchivedSessionListItem[];
  currentTime: Date;
  onOpen: (session: ArchivedSessionListItem) => void;
  onRestore: (sessionId: string) => void;
  onDelete: (session: ArchivedSessionListItem) => void;
  t: TFunction;
};

/** Rendered by SidebarProjectChats for its archive filter: the project's archived sessions. */
export default function SidebarArchivedSessions({
  sessions,
  currentTime,
  onOpen,
  onRestore,
  onDelete,
  t,
}: SidebarArchivedSessionsProps) {
  if (sessions.length === 0) {
    return (
      <p className="px-3 py-4 text-center text-xs text-muted-foreground">
        {t('projectTree.noArchivedSessions', { defaultValue: 'No archived sessions in this project' })}
      </p>
    );
  }

  return sessions.map((session) => (
    <div key={session.sessionId} className="flex items-center gap-0.5 rounded-md pr-1 hover:bg-accent/50">
      <button
        type="button"
        onClick={() => onOpen(session)}
        title={session.sessionTitle}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left"
      >
        <LLMProviderLogo provider={session.provider} className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm text-foreground">{session.sessionTitle}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {formatCompactAge(session.lastActivity, currentTime)}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onRestore(session.sessionId)}
        title={t('archived.restore', 'Restore session')}
        aria-label={`${t('archived.restore', 'Restore session')}: ${session.sessionTitle}`}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onDelete(session)}
        title={t('archived.deletePermanently', 'Delete permanently')}
        aria-label={`${t('archived.deletePermanently', 'Delete permanently')}: ${session.sessionTitle}`}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  ));
}
