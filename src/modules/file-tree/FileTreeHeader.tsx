import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { ChevronDown, Eye, FileText, FolderPlus, List, Loader2, RefreshCw, Search, TableProperties, Upload, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { IconButton, Input } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { FileTreeViewMode } from '@/shared/types';

type FileTreeHeaderProps = {
  /** Off in the sidebar, whose tab already says Files and whose width the toolbar needs. */
  showTitle: boolean;
  viewMode: FileTreeViewMode;
  onViewModeChange: (mode: FileTreeViewMode) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  // Toolbar actions
  onNewFile?: () => void;
  onNewFolder?: () => void;
  onUploadFiles?: (files: FileList) => void;
  onRefresh?: () => void;
  onCollapseAll?: () => void;
  // Loading state
  loading?: boolean;
  operationLoading?: boolean;
  isUploading?: boolean;
  uploadProgress?: number | null;
  // Per-file size limit the server reported, e.g. "200MB"
  maxUploadSizeLabel: string;
};

const VIEW_MODES: { mode: FileTreeViewMode; icon: LucideIcon; labelKey: string }[] = [
  { mode: 'simple', icon: List, labelKey: 'fileTree.simpleView' },
  { mode: 'compact', icon: Eye, labelKey: 'fileTree.compactView' },
  { mode: 'detailed', icon: TableProperties, labelKey: 'fileTree.detailedView' },
];

/** Rendered by FileTree to host the search box, view-mode switch and the create/upload/refresh/collapse actions. */
export default function FileTreeHeader({
  showTitle,
  viewMode,
  onViewModeChange,
  searchQuery,
  onSearchQueryChange,
  onNewFile,
  onNewFolder,
  onUploadFiles,
  onRefresh,
  onCollapseAll,
  loading,
  operationLoading,
  isUploading,
  uploadProgress,
  maxUploadSizeLabel,
}: FileTreeHeaderProps) {
  const { t } = useTranslation();
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const handleUploadInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    if (files && files.length > 0) {
      onUploadFiles?.(files);
    }
    event.target.value = '';
  };

  return (
    <div className={cn('space-y-1 pb-1', showTitle ? 'border-b border-border px-3 pb-2 pt-3' : 'pl-1')}>
      {/* Title and Toolbar */}
      <div className="flex items-center justify-between">
        {showTitle && <h3 className="text-sm font-medium text-foreground">{t('fileTree.files')}</h3>}
        <div className={cn('flex items-center', showTitle ? 'gap-0.5' : 'flex-1 flex-wrap justify-end [&_button]:w-6')}>
          {/* Action buttons */}
          {onUploadFiles && (
            <>
              <input
                ref={uploadInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleUploadInputChange}
                tabIndex={-1}
                aria-hidden="true"
              />
              <IconButton
                icon={isUploading ? Loader2 : Upload}
                iconClassName={cn(isUploading && 'animate-spin')}
                label={
                  isUploading
                    ? t('fileTree.uploadingFiles', 'Uploading files')
                    : t('fileTree.uploadFiles', 'Upload files (max {{size}} each)', { size: maxUploadSizeLabel })
                }
                onClick={() => uploadInputRef.current?.click()}
                disabled={operationLoading}
              >
                {isUploading && typeof uploadProgress === 'number' && (
                  <span className="absolute bottom-0.5 left-1/2 h-0.5 w-4 -translate-x-1/2 overflow-hidden rounded-full bg-primary/20">
                    <span
                      className="block h-full rounded-full bg-primary transition-[width] duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </span>
                )}
              </IconButton>
            </>
          )}
          {onNewFile && (
            <IconButton icon={FileText} label={t('fileTree.newFile', 'New File (Cmd+N)')} onClick={onNewFile} disabled={operationLoading} />
          )}
          {onNewFolder && (
            <IconButton icon={FolderPlus} label={t('fileTree.newFolder', 'New Folder (Cmd+Shift+N)')} onClick={onNewFolder} disabled={operationLoading} />
          )}
          {onRefresh && (
            <IconButton
              icon={RefreshCw}
              iconClassName={cn(loading && 'animate-spin')}
              label={t('fileTree.refresh', 'Refresh')}
              onClick={onRefresh}
              disabled={operationLoading}
            />
          )}
          {onCollapseAll && (
            <IconButton icon={ChevronDown} label={t('fileTree.collapseAll', 'Collapse All')} onClick={onCollapseAll} />
          )}
          {/* Divider */}
          <div className="mx-0.5 h-4 w-px bg-border" />
          {VIEW_MODES.map(({ mode, icon, labelKey }) => (
            <IconButton key={mode} icon={icon} label={t(labelKey)} isPressed={viewMode === mode} onClick={() => onViewModeChange(mode)} />
          ))}
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/50" />
        <Input
          type="text"
          placeholder={t('fileTree.searchPlaceholder')}
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          className="nav-search-input h-8 max-md:h-10 rounded-lg border-0 pl-8 pr-8 text-sm shadow-none placeholder:text-muted-foreground/40 focus-visible:ring-0"
        />
        {searchQuery && (
          <IconButton
            icon={X}
            iconClassName="h-3 w-3"
            className="absolute right-1.5 top-1/2 h-5 w-5 -translate-y-1/2 max-md:right-0"
            label={t('fileTree.clearSearch')}
            onClick={() => onSearchQueryChange('')}
          />
        )}
      </div>
    </div>
  );
}
