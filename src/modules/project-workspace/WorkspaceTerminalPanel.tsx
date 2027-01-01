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
  /** Takes the whole main region: under a touch keyboard a docked strip would be a few lines high. */
  isMobile: boolean;
  isOpen: boolean;
  onClose: () => void;
};

/** Rendered by WorkspaceMain under the main region, or over it on a phone: an ordinary login shell in the project folder, unrelated to the agent session. */
export default function WorkspaceTerminalPanel({ project, isMobile, isOpen, onClose }: WorkspaceTerminalPanelProps) {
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
      className={!isOpen
        ? 'hidden'
        : isMobile
          ? 'pwa-header-safe absolute inset-0 z-20 flex flex-col bg-background'
          : 'relative flex shrink-0 flex-col border-t border-border'}
      style={isMobile ? undefined : { height }}
    >
      {!isMobile && <div
        role="separator"
        aria-orientation="horizontal"
        className="absolute inset-x-0 -top-0.5 z-10 h-1 cursor-row-resize touch-none hover:bg-primary/40"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={handleResize}
      />}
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
