import type { LucideIcon } from 'lucide-react';

import { cn } from '@/shared/utils';

type SidebarIconButtonProps = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  /** Given for a button that switches something on and off. */
  isPressed?: boolean;
  /** A count worth seeing without pressing the button. */
  badge?: number;
  className?: string;
};

/** Rendered throughout the desktop sidebar's rows for the actions that are only an icon. */
export default function SidebarIconButton({ icon: Icon, label, onClick, isPressed, badge = 0, className }: SidebarIconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isPressed}
      onClick={onClick}
      className={cn(
        'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        isPressed && 'bg-accent text-foreground',
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[8px] font-semibold leading-none text-white">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}
