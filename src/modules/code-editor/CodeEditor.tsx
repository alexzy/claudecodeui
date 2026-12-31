import { EditorView } from '@codemirror/view';
import { getChunks, unifiedMergeView } from '@codemirror/merge';
import type { Extension } from '@codemirror/state';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/shared/context/ThemeContext';
import { useCodeEditorDocument } from '@/modules/code-editor/hooks/useCodeEditorDocument';
import { useCodeEditorSettings } from '@/modules/code-editor/hooks/useCodeEditorSettings';
import { useEditorKeyboardShortcuts } from '@/modules/code-editor/hooks/useEditorKeyboardShortcuts';
import type { CodeEditorFile, CodeEditorGotoTarget } from '@/shared/types';
import { createMinimapExtension, createScrollToFirstChunkExtension, getLanguageExtensions } from '@/modules/code-editor/utils/editorExtensions';
import { getEditorStyles } from '@/modules/code-editor/utils/editorStyles';
import CodeEditorFooter from '@/modules/code-editor/CodeEditorFooter';
import CodeEditorDiffControls from '@/modules/code-editor/CodeEditorDiffControls';
import CodeEditorHeader, { HEADER_BUTTON_CLASS_NAME } from '@/modules/code-editor/CodeEditorHeader';
import CodeEditorLoadingState from '@/modules/code-editor/CodeEditorLoadingState';
import CodeEditorSurface from '@/modules/code-editor/CodeEditorSurface';
import CodeEditorBinaryFile from '@/modules/code-editor/CodeEditorBinaryFile';
import HtmlPreviewPane from '@/modules/code-editor/HtmlPreviewPane';
import CodeEditorMediaPreview from '@/modules/code-editor/CodeEditorMediaPreview';

type CodeEditorProps = {
  file: CodeEditorFile;
  onClose: () => void;
  // Reports whether the buffer differs from the file on disk, so the owner can
  // guard replacing this editor with another file the same way closing is.
  onUnsavedChangesChange?: (hasUnsavedChanges: boolean) => void;
  projectPath?: string;
  isSidebar?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: (() => void) | null;
  onPopOut?: (() => void) | null;
};

/** Rendered by the code-editor module's own EditorSidebar, and re-exported on the module barrel, as the full CodeMirror editor for one open file. */
export default function CodeEditor({
  file,
  onClose,
  onUnsavedChangesChange,
  projectPath,
  isSidebar = false,
  isExpanded = false,
  onToggleExpand = null,
  onPopOut = null,
}: CodeEditorProps) {
  const { t } = useTranslation('codeEditor');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDiff, setShowDiff] = useState(Boolean(file.diffInfo));
  const [markdownPreview, setMarkdownPreview] = useState(false);
  // Path of the HTML file being previewed; a path rather than a flag, so opening another file shows its source.
  const [htmlPreviewPath, setHtmlPreviewPath] = useState<string | null>(null);
  const htmlPreview = htmlPreviewPath === file.path;
  // Where the preview puts its buttons; state, because the preview can only render them once the header is there.
  const [previewActionsSlot, setPreviewActionsSlot] = useState<HTMLElement | null>(null);
  // The live editor and its number of changes, for the header's change buttons.
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [changeCount, setChangeCount] = useState(0);

  // The code editor follows the app-wide theme; it has no theme of its own.
  const { isDarkMode } = useTheme();

  const {
    wordWrap,
    minimapEnabled,
    showLineNumbers,
    fontSize,
  } = useCodeEditorSettings();

  const {
    content,
    setContent,
    loading,
    saving,
    saveSuccess,
    saveError,
    isBinary,
    previewKind,
    fileProjectId,
    hasUnsavedChanges,
    handleSave,
    handleDownload,
    handleDownloadOriginal,
  } = useCodeEditorDocument({
    file,
    projectPath,
  });

  // Every way of closing (Escape, the header X, the binary and media views)
  // goes through here: a dirty buffer asks first, a clean one closes at once.
  const requestClose = useCallback(() => {
    if (
      hasUnsavedChanges
      && !window.confirm(t('unsavedChanges.confirmClose', 'You have unsaved changes. Close this file and discard them?'))
    ) {
      return;
    }
    onClose();
  }, [hasUnsavedChanges, onClose, t]);

  // Cleared on unmount so a closed editor can never block the next open.
  useEffect(() => {
    onUnsavedChangesChange?.(hasUnsavedChanges);
    return () => onUnsavedChangesChange?.(false);
  }, [hasUnsavedChanges, onUnsavedChangesChange]);

  // The browser only shows its leave-page prompt while a listener is attached,
  // so one is registered for exactly as long as there is something to lose.
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Legacy trigger for browsers that ignore preventDefault() here (Chrome/Edge < 119).
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [hasUnsavedChanges]);

  // Keyed on the file object rather than on the line number: `useEditorSidebar`
  // builds a new one per open, so clicking the same `path:line` reference again
  // jumps again, while editing the open file never re-triggers the jump.
  const gotoTarget = useMemo<CodeEditorGotoTarget | null>(
    () => (file.line ? { line: file.line } : null),
    [file],
  );

  const isMarkdownFile = useMemo(() => {
    const extension = file.name.split('.').pop()?.toLowerCase();
    return extension === 'md' || extension === 'markdown';
  }, [file.name]);

  const isHtmlPreviewFile = useMemo(() => {
    const extension = file.name.split('.').pop()?.toLowerCase();
    return extension === 'html' || extension === 'htm';
  }, [file.name]);

  const minimapExtension = useMemo(
    () => (
      createMinimapExtension({
        file,
        showDiff,
        minimapEnabled,
        isDarkMode,
      })
    ),
    [file, isDarkMode, minimapEnabled, showDiff],
  );

  const scrollToFirstChunkExtension = useMemo(
    () => createScrollToFirstChunkExtension({ file, showDiff }),
    [file, showDiff],
  );

  // A new editor reports no update, so its changes are counted here first.
  const handleViewCreated = useCallback((view: EditorView) => {
    setEditorView(view);
    setChangeCount(getChunks(view.state)?.chunks.length ?? 0);
  }, []);

  // Counted on every edit, which can add, merge or undo changes.
  const changeCountExtension = useMemo(
    () => EditorView.updateListener.of((update) => setChangeCount(getChunks(update.state)?.chunks.length ?? 0)),
    [],
  );

  const extensions = useMemo(() => {
    const allExtensions: Extension[] = [
      ...getLanguageExtensions(file.name),
      changeCountExtension,
    ];

    if (file.diffInfo && showDiff && file.diffInfo.old_string !== undefined) {
      allExtensions.push(
        unifiedMergeView({
          original: file.diffInfo.old_string,
          mergeControls: false,
          highlightChanges: true,
          syntaxHighlightDeletions: false,
          gutter: true,
        }),
      );
      allExtensions.push(...minimapExtension);
      allExtensions.push(...scrollToFirstChunkExtension);
    }

    if (wordWrap) {
      allExtensions.push(EditorView.lineWrapping);
    }

    return allExtensions;
  }, [
    file.diffInfo,
    file.name,
    minimapExtension,
    scrollToFirstChunkExtension,
    showDiff,
    changeCountExtension,
    wordWrap,
  ]);

  useEditorKeyboardShortcuts({
    onSave: handleSave,
    onClose: requestClose,
    dependency: content,
  });

  if (loading) {
    return (
      <CodeEditorLoadingState
        isDarkMode={isDarkMode}
        isSidebar={isSidebar}
        loadingText={t('loading', { fileName: file.name })}
      />
    );
  }

  // Natively previewable media (image/pdf/audio/video) is rendered inline
  // instead of showing the generic "cannot be displayed" placeholder.
  if (previewKind) {
    return (
      <CodeEditorMediaPreview
        file={file}
        kind={previewKind}
        projectId={fileProjectId}
        isSidebar={isSidebar}
        isFullscreen={isFullscreen}
        onClose={requestClose}
        onToggleFullscreen={() => setIsFullscreen((previous) => !previous)}
        labels={{
          loading: t('filePreview.loading', 'Loading preview...'),
          error: t('filePreview.error', 'Unable to display this file.'),
          openInNewTab: t('filePreview.openInNewTab', 'Open in new tab'),
          fullscreen: t('actions.fullscreen', 'Fullscreen'),
          exitFullscreen: t('actions.exitFullscreen', 'Exit fullscreen'),
          close: t('actions.close', 'Close'),
        }}
      />
    );
  }

  // Binary file display
  if (isBinary) {
    return (
      <CodeEditorBinaryFile
        key={`${file.projectId ?? ''}:${file.path}`}
        file={file}
        isSidebar={isSidebar}
        isFullscreen={isFullscreen}
        onClose={requestClose}
        onToggleFullscreen={() => setIsFullscreen((previous) => !previous)}
        onDownload={handleDownloadOriginal}
        title={t('binaryFile.title', 'Binary File')}
        message={t('binaryFile.message', 'The file "{{fileName}}" cannot be displayed in the text editor because it is a binary file.', { fileName: file.name })}
        labels={{
          download: t('binaryFile.download', 'Download original file'),
          downloading: t('binaryFile.downloading', 'Downloading…'),
          downloadFailed: t('binaryFile.downloadFailed', 'Could not download the file. Please try again.'),
          close: t('actions.close', 'Close'),
        }}
      />
    );
  }

  const outerContainerClassName = isSidebar
    ? 'w-full h-full flex flex-col'
    : `fixed inset-0 z-[9999] md:bg-black/50 md:flex md:items-center md:justify-center md:p-4 ${isFullscreen ? 'md:p-0' : ''}`;

  const innerContainerClassName = isSidebar
    ? 'bg-background flex flex-col w-full h-full'
    : `bg-background shadow-2xl flex flex-col w-full h-full md:rounded-lg md:shadow-2xl${
      isFullscreen ? ' md:w-full md:h-full md:rounded-none' : ' md:w-full md:max-w-6xl md:h-[80vh] md:max-h-[80vh]'
    }`;

  return (
    <>
      <style>{getEditorStyles(isDarkMode)}</style>
      <div className={outerContainerClassName}>
        <div className={innerContainerClassName}>
          <CodeEditorHeader
            file={file}
            isSidebar={isSidebar}
            isFullscreen={isFullscreen}
            isMarkdownFile={isMarkdownFile}
            isHtmlPreviewFile={isHtmlPreviewFile}
            markdownPreview={markdownPreview}
            saving={saving}
            saveSuccess={saveSuccess}
            hasUnsavedChanges={hasUnsavedChanges}
            onToggleMarkdownPreview={() => setMarkdownPreview((previous) => !previous)}
            htmlPreview={htmlPreview}
            onToggleHtmlPreview={() => setHtmlPreviewPath(htmlPreview ? null : file.path)}
            diffControls={file.diffInfo && !htmlPreview && !(markdownPreview && isMarkdownFile) ? (
              <CodeEditorDiffControls
                key={file.path}
                view={editorView}
                changeCount={changeCount}
                showDiff={showDiff}
                onToggleDiff={() => setShowDiff((previous) => !previous)}
                buttonClassName={HEADER_BUTTON_CLASS_NAME}
              />
            ) : null}
            onPreviewActionsSlot={setPreviewActionsSlot}
            onPopOut={onPopOut}
            isExpanded={isExpanded}
            onToggleExpand={onToggleExpand}
            onDownload={handleDownload}
            onSave={handleSave}
            onToggleFullscreen={() => setIsFullscreen((previous) => !previous)}
            onClose={requestClose}
            labels={{
              showingChanges: t('header.showingChanges'),
              copyPath: t('actions.copyPath', 'Copy file path'),
              pathCopied: t('actions.pathCopied', 'File path copied'),
              editMarkdown: t('actions.editMarkdown'),
              previewMarkdown: t('actions.previewMarkdown'),
              previewHtml: t('htmlPreview.show', 'Preview page'),
              editHtml: t('htmlPreview.hide', 'Show source'),
              popOut: t('toolbar.popOut', 'Open in a window'),
              collapse: t('toolbar.collapse'),
              expand: t('toolbar.expand'),
              download: t('actions.download'),
              save: t('actions.save'),
              saving: t('actions.saving'),
              saved: t('actions.saved'),
              fullscreen: t('actions.fullscreen'),
              exitFullscreen: t('actions.exitFullscreen'),
              close: t('actions.close'),
              unsavedChanges: t('unsavedChanges.indicator', 'Unsaved changes'),
            }}
          />

          {saveError && (
            <div className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-300">
              {saveError}
            </div>
          )}

          <div className="flex-1 overflow-hidden">
            {htmlPreview && fileProjectId ? (
              <HtmlPreviewPane
                key={`${fileProjectId}:${file.path}`}
                projectId={fileProjectId}
                filePath={file.path}
                hasUnsavedChanges={hasUnsavedChanges}
                actionsSlot={previewActionsSlot}
                buttonClassName={HEADER_BUTTON_CLASS_NAME}
              />
            ) : (
            <CodeEditorSurface
              content={content}
              onChange={setContent}
              markdownPreview={markdownPreview}
              isMarkdownFile={isMarkdownFile}
              isDarkMode={isDarkMode}
              fontSize={fontSize}
              showLineNumbers={showLineNumbers}
              extensions={extensions}
              gotoTarget={gotoTarget}
              onViewCreated={handleViewCreated}
            />
            )}
          </div>

          <CodeEditorFooter
            content={content}
            linesLabel={t('footer.lines')}
            charactersLabel={t('footer.characters')}
            shortcutsLabel={t('footer.shortcuts')}
          />
        </div>
      </div>
    </>
  );
}
