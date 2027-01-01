import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/shared/utils';

type SidebarSectionRowProps = {
  icon: LucideIcon;
  label: ReactNode;
  isExpanded: boolean;
  onToggle: () => void;
};

/** Rendered by SidebarTree and SidebarProjectNode for every foldable heading, sized like the footer's links so a folded sidebar reads as one list. */
export default function SidebarSectionRow({ icon: Icon, label, isExpanded, onToggle }: SidebarSectionRowProps) {
  return (
    <button
      type="button"
      aria-expanded={isExpanded}
      onClick={onToggle}
      className={cn(
        'flex h-8 max-md:h-11 w-full shrink-0 items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-accent/60 hover:text-foreground',
        isExpanded ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 max-md:h-4 max-md:w-4" />
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{label}</span>
      <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 transition-transform', isExpanded && 'rotate-90')} />
    </button>
  );
}
