import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/shared/utils';

type IconButtonProps = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  /** Given for a button that switches something on and off. */
  isPressed?: boolean;
  /** A count worth seeing without pressing the button. */
  badge?: number;
  disabled?: boolean;
  className?: string;
  /** For the icon alone, such as the spin while something loads. */
  iconClassName?: string;
  /** Drawn beside or over the icon, such as a count or a progress bar. */
  children?: ReactNode;
};

/** The quiet icon-only action of the sidebar, file-tree and git-panel modules, which share the sidebar and have to look alike there. */
export function IconButton({ icon: Icon, label, onClick, isPressed, badge = 0, disabled, className, iconClassName, children }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isPressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50',
        // Sized for a finger where the sidebar is a drawer.
        'max-md:h-10 max-md:w-9',
        isPressed && 'bg-accent text-foreground',
        className,
      )}
    >
      <Icon className={cn('h-3.5 w-3.5 shrink-0 max-md:h-4 max-md:w-4', iconClassName)} />
      {children}
      {badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[8px] font-semibold leading-none text-white">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}
