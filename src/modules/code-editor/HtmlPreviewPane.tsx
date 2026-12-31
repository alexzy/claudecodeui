import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ExternalLink, Link2, Link2Off, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { api, readApiJson } from '@/shared/api';
import { Button } from '@/shared/ui';
import { copyTextToClipboard } from '@/shared/utils';

type HtmlPreviewPaneProps = {
  projectId: string;
  filePath: string;
  hasUnsavedChanges: boolean;
  /** Place in the editor's header for the buttons, which act on the link kept here. */
  actionsSlot: HTMLElement | null;
  buttonClassName: string;
};

type PreviewLink = { id: string; url: string; rootPath: string };

/** Rendered by CodeEditor in place of the source while an HTML file is previewed. */
export default function HtmlPreviewPane({ projectId, filePath, hasUnsavedChanges, actionsSlot, buttonClassName }: HtmlPreviewPaneProps) {
  const { t } = useTranslation('codeEditor');
  // The page's own address, which the frame, the new tab and the copied link all share.
  const [link, setLink] = useState<PreviewLink | null>(null);
  // Shown instead of the frame when the server refuses the file.
  const [error, setError] = useState<string | null>(null);
  // Remounts the frame: its document has an opaque origin, so it cannot be reloaded from here.
  const [reloadCount, setReloadCount] = useState(0);
  // Confirms the copy on the button for a moment.
  const [isCopied, setIsCopied] = useState(false);
  // Revoking cuts off everyone the link was given to, so it takes a second click.
  const [isConfirmingRevoke, setIsConfirmingRevoke] = useState(false);
  // Counts the links asked for; a new one is only made on request once the last was revoked.
  const [linkRequest, setLinkRequest] = useState(0);
  const [isRevoked, setIsRevoked] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    api.createPreview(projectId, filePath)
      .then((response) => readApiJson<PreviewLink>(response))
      .then((created) => { if (isCurrent) setLink(created); })
      .catch((cause: unknown) => {
        if (isCurrent) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => { isCurrent = false; };
  }, [projectId, filePath, linkRequest]);

  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const revoke = async () => {
    if (!link) return;
    setIsConfirmingRevoke(false);
    try {
      const response = await api.revokePreview(link.id);
      // Already gone is what was asked for.
      if (!response.ok && response.status !== 404) throw new Error(t('htmlPreview.revokeFailed', 'Could not revoke the link.'));
      setLink(null);
      setIsRevoked(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const address = link ? new URL(link.url, window.location.origin).href : '';
  const sharedFolder = link ? t('htmlPreview.sharedFolder', 'Shared folder: {{folder}}', { folder: link.rootPath }) : '';
  const labels = {
    reload: t('htmlPreview.reload', 'Reload'),
    open: t('htmlPreview.openInNewTab', 'Open in new tab'),
    copy: t('htmlPreview.copyLink', 'Copy link (anyone who can reach this server can open it)'),
    revoke: t('htmlPreview.revoke', 'Revoke link'),
  };

  return (
    <div className="flex h-full flex-col">
      {actionsSlot && createPortal(
        <>
          <button type="button" className={buttonClassName} disabled={!link} title={labels.reload} aria-label={labels.reload} onClick={() => setReloadCount((count) => count + 1)}>
            <RefreshCw className="h-4 w-4" />
          </button>
          <button type="button" className={buttonClassName} disabled={!link} title={labels.open} aria-label={labels.open} onClick={() => window.open(address, '_blank', 'noopener')}>
            <ExternalLink className="h-4 w-4" />
          </button>
          <button type="button" className={buttonClassName} disabled={!link} title={`${labels.copy}\n${sharedFolder}`} aria-label={labels.copy} onClick={() => void copyTextToClipboard(address).then(setIsCopied)}>
            {isCopied ? <Check className="h-4 w-4 text-green-600" /> : <Link2 className="h-4 w-4" />}
          </button>
          <button type="button" className={buttonClassName} disabled={!link} title={labels.revoke} aria-label={labels.revoke} onClick={() => setIsConfirmingRevoke(true)}>
            <Link2Off className="h-4 w-4" />
          </button>
        </>,
        actionsSlot,
      )}
      {hasUnsavedChanges && (
        <p className="shrink-0 border-b border-border px-3 py-1 text-xs text-muted-foreground">
          {t('htmlPreview.unsaved', 'Showing the saved file; save to see your changes.')}
        </p>
      )}
      {isConfirmingRevoke && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/50 px-3 py-2 text-xs text-foreground">
          <span className="min-w-0 flex-1 basis-48 break-words">
            {t('htmlPreview.confirmRevoke', 'Everyone you gave a link to this folder will lose access.')}
            <span className="block text-muted-foreground">{sharedFolder}</span>
          </span>
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setIsConfirmingRevoke(false)}>{t('htmlPreview.cancel', 'Cancel')}</Button>
          <Button variant="destructive" size="sm" className="h-7 text-xs" onClick={() => void revoke()}>{labels.revoke}</Button>
        </div>
      )}
      {isRevoked && (
        <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
          <p>{t('htmlPreview.revoked', 'The link has been revoked.')}</p>
          <Button variant="outline" size="sm" onClick={() => { setIsRevoked(false); setLinkRequest((count) => count + 1); }}>
            {t('htmlPreview.createLink', 'Create a new link and preview')}
          </Button>
        </div>
      )}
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
