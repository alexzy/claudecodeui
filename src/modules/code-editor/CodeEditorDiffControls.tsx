import { useState } from 'react';
import { getChunks } from '@codemirror/merge';
import { EditorView } from '@codemirror/view';
import { ChevronDown, ChevronUp, FileDiff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type CodeEditorDiffControlsProps = {
  view: EditorView | null;
  /** How many changes the editor marks now; editing the file adds and removes some. */
  changeCount: number;
  showDiff: boolean;
  onToggleDiff: () => void;
  buttonClassName: string;
};

/** Rendered by CodeEditorHeader for a file opened from a change: steps through its changes and turns their marks on and off. */
export default function CodeEditorDiffControls({ view, changeCount, showDiff, onToggleDiff, buttonClassName }: CodeEditorDiffControlsProps) {
  const { t } = useTranslation('codeEditor');
  // The change last jumped to; the editor opens at the first.
  const [chosenIndex, setChosenIndex] = useState(0);
  const index = Math.max(0, Math.min(chosenIndex, changeCount - 1));

  const step = (offset: number) => {
    if (!view || changeCount === 0) return;
    const nextIndex = (index + offset + changeCount) % changeCount;
    const change = getChunks(view.state)?.chunks[nextIndex];
    if (change) view.dispatch({ effects: EditorView.scrollIntoView(change.fromB, { y: 'center' }) });
    setChosenIndex(nextIndex);
  };

  const toggleLabel = showDiff ? t('toolbar.hideDiff') : t('toolbar.showDiff');
  return (
    <>
      {showDiff && (
        <>
          <span className="px-1 text-xs tabular-nums text-muted-foreground" title={`${changeCount} ${t('toolbar.changes')}`}>
            {changeCount > 0 ? `${index + 1}/${changeCount}` : '0'}
          </span>
          <button type="button" className={buttonClassName} disabled={changeCount === 0} title={t('toolbar.previousChange')} aria-label={t('toolbar.previousChange')} onClick={() => step(-1)}>
            <ChevronUp className="h-4 w-4" />
          </button>
          <button type="button" className={buttonClassName} disabled={changeCount === 0} title={t('toolbar.nextChange')} aria-label={t('toolbar.nextChange')} onClick={() => step(1)}>
            <ChevronDown className="h-4 w-4" />
          </button>
        </>
      )}
      <button type="button" aria-pressed={showDiff} className={buttonClassName} title={toggleLabel} aria-label={toggleLabel} onClick={onToggleDiff}>
        <FileDiff className={showDiff ? 'h-4 w-4 text-primary' : 'h-4 w-4'} />
      </button>
    </>
  );
}
