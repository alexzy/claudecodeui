import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { api, readApiJson } from '@/shared/api';
import { copyTextToClipboard } from '@/shared/utils';

type HtmlPreviewPaneProps = {
  projectId: string;
  filePath: string;
  hasUnsavedChanges: boolean;
};

type PreviewLink = { url: string; rootPath: string };

const BUTTON_CLASS_NAME = 'rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40';

/** Rendered by CodeEditor in place of the source while an HTML file is previewed. */
export default function HtmlPreviewPane({ projectId, filePath, hasUnsavedChanges }: HtmlPreviewPaneProps) {
  const { t } = useTranslation('codeEditor');
  // The page's own address, which the frame, the new tab and the copied link all share.
  const [link, setLink] = useState<PreviewLink | null>(null);
  // Shown instead of the frame when the server refuses the file.
  const [error, setError] = useState<string | null>(null);
  // Remounts the frame: its document has an opaque origin, so it cannot be reloaded from here.
  const [reloadCount, setReloadCount] = useState(0);
  // Confirms the copy on the button for a moment.
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    api.createPreview(projectId, filePath)
      .then((response) => readApiJson<PreviewLink>(response))
      .then((created) => { if (isCurrent) setLink(created); })
      .catch((cause: unknown) => {
        if (isCurrent) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => { isCurrent = false; };
  }, [projectId, filePath]);

  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const address = link ? new URL(link.url, window.location.origin).href : '';
  const labels = {
    reload: t('htmlPreview.reload', 'Reload'),
    open: t('htmlPreview.openInNewTab', 'Open in new tab'),
    copy: t('htmlPreview.copyLink', 'Copy link (anyone who can reach this server can open it)'),
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-1 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate" title={link?.rootPath}>
          {hasUnsavedChanges
            ? t('htmlPreview.unsaved', 'Showing the saved file; save to see your changes.')
            : link && t('htmlPreview.sharedFolder', 'Shared folder: {{folder}}', { folder: link.rootPath })}
        </span>
        <button type="button" className={BUTTON_CLASS_NAME} disabled={!link} title={labels.reload} aria-label={labels.reload} onClick={() => setReloadCount((count) => count + 1)}>
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={BUTTON_CLASS_NAME} disabled={!link} title={labels.open} aria-label={labels.open} onClick={() => window.open(address, '_blank', 'noopener')}>
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={BUTTON_CLASS_NAME} disabled={!link} title={labels.copy} aria-label={labels.copy} onClick={() => void copyTextToClipboard(address).then(setIsCopied)}>
          {isCopied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      {error && <p className="p-4 text-sm text-destructive">{error}</p>}
      {link && !error && (
        <iframe
          key={reloadCount}
          title={filePath}
          src={link.url}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      )}
    </div>
  );
}
