import { FileText, GitBranch, GitCompare, GitFork, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GitPanelView } from '@/shared/types';
import { cn } from '@/shared/utils';

type GitViewTabsProps = {
  activeView: GitPanelView;
  isHidden: boolean;
  changeCount: number;
  /** Narrow container: tabs keep their width and scroll, whatever the window size. */
  isCompact: boolean;
  onChange: (view: GitPanelView) => void;
};

const TABS: { id: GitPanelView; labelKey: string; Icon: typeof FileText }[] = [
  { id: 'changes', labelKey: 'git:tabs.changes', Icon: FileText },
  { id: 'compare', labelKey: 'git:tabs.compare', Icon: GitCompare },
  { id: 'history', labelKey: 'git:tabs.history', Icon: History },
  { id: 'branches', labelKey: 'git:tabs.branches', Icon: GitBranch },
  { id: 'worktrees', labelKey: 'git:tabs.worktrees', Icon: GitFork },
];

/** Rendered by GitPanel to switch between its changes, compare, commits, branches and worktrees views. */
export default function GitViewTabs({ activeView, isHidden, changeCount, isCompact, onChange }: GitViewTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      className={`${isCompact ? '' : 'border-b border-border/60'} transition-all duration-300 ease-in-out ${
        isHidden ? 'max-h-0 -translate-y-2 overflow-hidden opacity-0' : 'max-h-16 translate-y-0 opacity-100'
      }`}
    >
      <div
        className={cn('scrollbar-hide flex w-full snap-x overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]', isCompact && 'gap-0.5 py-1')}
        role="tablist"
        aria-label={t('git:tabs.ariaLabel')}
      >
        {TABS.map(({ id, labelKey, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeView === id}
            title={isCompact ? t(labelKey) : undefined}
            onClick={() => onChange(id)}
            className={cn(
              'min-w-max flex-none snap-start text-sm transition-colors',
              isCompact ? 'h-7 rounded-md px-2 max-md:h-10 max-md:px-3' : 'px-4 py-2 font-medium sm:min-w-0 sm:flex-1',
              activeView !== id && 'text-muted-foreground hover:text-foreground',
              activeView !== id && isCompact && 'hover:bg-accent',
              activeView === id && (isCompact ? 'bg-accent text-foreground' : 'border-b-2 border-primary text-primary'),
            )}
          >
            <span className={cn('flex items-center justify-center', isCompact ? 'gap-1.5' : 'gap-2')}>
              <Icon className={isCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
              {/* The narrow container is the sidebar, where five names do not fit. */}
              <span className={cn(isCompact && activeView !== id && 'sr-only')}>{t(labelKey)}</span>
              {id === 'changes' && changeCount > 0 && (
                <span className={isCompact ? 'text-xs text-muted-foreground' : 'rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary'}>
                  {changeCount}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
