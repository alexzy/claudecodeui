import { useCallback, useState } from 'react';
import type { PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { StandaloneShell } from '@/modules/standalone-shell';
import type { Project } from '@/shared/types';

const DEFAULT_HEIGHT = 260;
const MIN_HEIGHT = 120;
/** Height always left to the pane above, so its composer stays reachable. */
const MIN_HEIGHT_ABOVE = 200;

type WorkspaceTerminalPanelProps = {
  project: Project;
  isOpen: boolean;
  onClose: () => void;
};

/** Rendered by WorkspaceMain under the main region: an ordinary login shell in the project folder, unrelated to the agent session. */
export default function WorkspaceTerminalPanel({ project, isOpen, onClose }: WorkspaceTerminalPanelProps) {
  const { t } = useTranslation('common');
  // Dragged height; only the ceiling depends on the window, so it is clamped while dragging.
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  // The project whose terminal has been opened. Closing the panel only hides it,
  // so reopening is instant, but another project must not start a shell unasked.
  const [startedProjectId, setStartedProjectId] = useState<string | null>(null);
  if (isOpen && startedProjectId !== project.projectId) setStartedProjectId(project.projectId);

  const handleResize = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const region = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
    if (!region) return;
    const ceiling = Math.max(MIN_HEIGHT, region.height - MIN_HEIGHT_ABOVE);
    setHeight(Math.min(ceiling, Math.max(MIN_HEIGHT, region.bottom - event.clientY)));
  }, []);

  if (startedProjectId !== project.projectId) return null;

  return (
    <div
      className={isOpen ? 'relative flex shrink-0 flex-col border-t border-border' : 'hidden'}
      style={{ height }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        className="absolute inset-x-0 -top-0.5 z-10 h-1 cursor-row-resize touch-none hover:bg-primary/40"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={handleResize}
      />
      <div className="min-h-0 flex-1">
        <StandaloneShell
          key={project.projectId}
          project={project}
          isPlainShell
          showHeader={false}
          isActive={isOpen}
          dock={{
            title: `${t('tabs.terminal', { defaultValue: 'Terminal' })} · ${project.fullPath}`,
            closeLabel: t('buttons.close', { defaultValue: 'Close' }),
            onClose,
          }}
        />
      </div>
    </div>
  );
}
