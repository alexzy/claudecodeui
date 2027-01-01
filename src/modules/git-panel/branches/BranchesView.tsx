import { Check, GitBranch, Globe, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ConfirmationRequest, GitRemoteStatus } from '@/shared/types';
import NewBranchModal from '@/modules/git-panel/modals/NewBranchModal';

type BranchesViewProps = {
  isMobile: boolean;
  isLoading: boolean;
  currentBranch: string;
  localBranches: string[];
  remoteBranches: string[];
  remoteStatus: GitRemoteStatus | null;
  isCreatingBranch: boolean;
  onSwitchBranch: (branchName: string) => Promise<boolean>;
  onCreateBranch: (branchName: string) => Promise<boolean>;
  onDeleteBranch: (branchName: string, force?: boolean) => Promise<boolean>;
  onRequestConfirmation: (request: ConfirmationRequest) => void;
};

// ---------------------------------------------------------------------------
// Branch row
// ---------------------------------------------------------------------------

type BranchRowProps = {
  name: string;
  isCurrent: boolean;
  isRemote: boolean;
  aheadCount: number;
  behindCount: number;
  isMobile: boolean;
  onSwitch: () => void;
  onDelete: () => void;
};

function BranchRow({ name, isCurrent, isRemote, aheadCount, behindCount, isMobile, onSwitch, onDelete }: BranchRowProps) {
  const { t } = useTranslation();
  return (
    <div
      className={`group flex items-center transition-colors hover:bg-accent/40 ${
        isMobile ? 'gap-2 rounded-md px-2 py-1.5 max-md:py-2.5' : 'gap-3 border-b border-border/40 px-4 py-3'
      } ${isCurrent ? (isMobile ? 'bg-accent/60' : 'bg-primary/5') : ''}`}
    >
      {/* Branch icon */}
      <div className={`flex shrink-0 items-center justify-center rounded-md ${isMobile ? 'border-0 !bg-transparent' : 'h-7 w-7 border'} ${
        isCurrent
          ? `border-primary/30 bg-primary/10 ${isMobile ? 'text-foreground' : 'text-primary'}`
          : isRemote
          ? 'border-border bg-muted text-muted-foreground'
          : 'border-border bg-muted/50 text-muted-foreground'
      }`}>
        {isRemote ? <Globe className="h-3.5 w-3.5" /> : <GitBranch className="h-3.5 w-3.5" />}
      </div>

      {/* Name + pills */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className={`truncate text-sm ${isMobile ? '' : 'font-medium'} ${isCurrent ? 'text-foreground' : 'text-foreground/80'}`}>
            {name}
          </span>
          {isCurrent && (
            <span className="shrink-0 text-xs text-muted-foreground">
              {t('git:branches.current')}
            </span>
          )}
          {isRemote && !isCurrent && (
            <span className="shrink-0 text-xs text-muted-foreground">
              {t('git:branches.remoteBadge')}
            </span>
          )}
        </div>
        {/* Ahead/behind — only meaningful for the current branch */}
        {isCurrent && (aheadCount > 0 || behindCount > 0) && (
          <div className="flex items-center gap-2 text-xs">
            {aheadCount > 0 && (
              <span className="text-green-600 dark:text-green-400">{t('git:branches.ahead', { n: aheadCount })}</span>
            )}
            {behindCount > 0 && (
              <span className="text-primary">{t('git:branches.behind', { n: behindCount })}</span>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className={`flex shrink-0 items-center gap-1 ${isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}>
        {isCurrent ? (
          <Check className="h-3.5 w-3.5 text-muted-foreground" />
        ) : !isRemote ? (
          <>
            <button
              onClick={onSwitch}
              className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title={t('git:branches.switchTo', { name })}
            >
              {t('git:branches.switch')}
            </button>
            <button
              onClick={onDelete}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              title={t('git:branches.deleteTo', { name })}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------

function SectionHeader({ label, count }: { label: string; count: number }) {
  return (
    <div className="sticky top-0 z-10 flex items-center justify-between bg-background/95 px-2 py-1.5 backdrop-blur-sm">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs text-muted-foreground">{count}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// BranchesView
// ---------------------------------------------------------------------------

/** Rendered by GitPanel for the Branches tab, listing local and remote branches with switch/create/delete actions. */
export default function BranchesView({
  isMobile,
  isLoading,
  currentBranch,
  localBranches,
  remoteBranches,
  remoteStatus,
  isCreatingBranch,
  onSwitchBranch,
  onCreateBranch,
  onDeleteBranch,
  onRequestConfirmation,
}: BranchesViewProps) {
  const { t } = useTranslation();
  const [showNewBranchModal, setShowNewBranchModal] = useState(false);
  const [branchSearchQuery, setBranchSearchQuery] = useState('');

  const aheadCount = remoteStatus?.ahead ?? 0;
  const behindCount = remoteStatus?.behind ?? 0;

  const normalizedQuery = branchSearchQuery.trim().toLowerCase();
  const filteredLocalBranches = useMemo(
    () => (normalizedQuery ? localBranches.filter((branch) => branch.toLowerCase().includes(normalizedQuery)) : localBranches),
    [localBranches, normalizedQuery],
  );
  const filteredRemoteBranches = useMemo(
    () => (normalizedQuery ? remoteBranches.filter((branch) => branch.toLowerCase().includes(normalizedQuery)) : remoteBranches),
    [normalizedQuery, remoteBranches],
  );

  const requestSwitch = (branch: string) => {
    onRequestConfirmation({
      type: 'commit', // reuse neutral type for switch
      message: t('git:branches.confirmSwitch', { branch }),
      onConfirm: () => void onSwitchBranch(branch),
    });
  };

  const requestDelete = (branch: string) => {
    onRequestConfirmation({
      type: 'deleteBranch',
      message: t('git:branches.confirmDelete', { branch }),
      onConfirm: () => void onDeleteBranch(branch),
      alternateConfirmation: {
        label: t('git:branches.forceDeleteLabel'),
        description: t('git:branches.forceDeleteDescription'),
        actionLabel: t('git:branches.forceDelete'),
        onConfirm: () => void onDeleteBranch(branch, true),
      },
    });
  };

  if (isLoading && localBranches.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center">
        <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Create branch button */}
      <div className="flex items-center justify-between gap-1 border-b border-border/40 py-1 pl-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {remoteBranches.length > 0
            ? t('git:branches.summaryLocalRemote', { local: localBranches.length, remote: remoteBranches.length })
            : t('git:branches.summaryLocal', { n: localBranches.length })}
        </span>
        <button
          onClick={() => setShowNewBranchModal(true)}
          className="flex h-7 max-md:h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('git:branches.newBranch')}
        </button>
      </div>

      {/* Branch search */}
      <div className="flex items-center gap-2 border-b border-border/40 px-2 py-1.5">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          type="text"
          value={branchSearchQuery}
          onChange={(event) => setBranchSearchQuery(event.target.value)}
          placeholder={t('git:branches.searchBranches')}
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {branchSearchQuery && (
          <button
            onClick={() => setBranchSearchQuery('')}
            className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
            title={t('git:branches.clearSearch')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Branch list */}
      <div className="flex-1 overflow-y-auto">
        {filteredLocalBranches.length > 0 && (
          <>
            <SectionHeader label={t('git:branches.localSection')} count={filteredLocalBranches.length} />
            {filteredLocalBranches.map((branch) => (
              <BranchRow
                key={`local:${branch}`}
                name={branch}
                isCurrent={branch === currentBranch}
                isRemote={false}
                aheadCount={branch === currentBranch ? aheadCount : 0}
                behindCount={branch === currentBranch ? behindCount : 0}
                isMobile={isMobile}
                onSwitch={() => requestSwitch(branch)}
                onDelete={() => requestDelete(branch)}
              />
            ))}
          </>
        )}

        {filteredRemoteBranches.length > 0 && (
          <>
            <SectionHeader label={t('git:branches.remoteSection')} count={filteredRemoteBranches.length} />
            {filteredRemoteBranches.map((branch) => (
              <BranchRow
                key={`remote:${branch}`}
                name={branch}
                isCurrent={false}
                isRemote={true}
                aheadCount={0}
                behindCount={0}
                isMobile={isMobile}
                onSwitch={() => requestSwitch(branch)}
                onDelete={() => requestDelete(branch)}
              />
            ))}
          </>
        )}

        {filteredLocalBranches.length === 0 && filteredRemoteBranches.length === 0 && (
          <div className="flex h-32 flex-col items-center justify-center gap-2 text-muted-foreground">
            <GitBranch className="h-10 w-10 opacity-30" />
            <p className="text-sm">{normalizedQuery ? t('git:branches.noMatch') : t('git:branches.noneFound')}</p>
          </div>
        )}
      </div>

      <NewBranchModal
        isOpen={showNewBranchModal}
        currentBranch={currentBranch}
        isCreatingBranch={isCreatingBranch}
        onClose={() => setShowNewBranchModal(false)}
        onCreateBranch={onCreateBranch}
      />
    </div>
  );
}
