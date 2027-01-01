import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';

import { Input } from '@/shared/ui';

type SidebarSearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  clearLabel: string;
  /** Shown at the end of the box while it is empty. */
  hint?: ReactNode;
  /** Icon buttons at the right of the box. */
  actions?: ReactNode;
};

/** Rendered by the desktop sidebar's Projects and Conversations sections and by SidebarProjectChats: one search row, the same everywhere. */
export default function SidebarSearchInput({ value, onChange, placeholder, clearLabel, hint, actions }: SidebarSearchInputProps) {
  return (
    <div className="flex items-center gap-0.5 py-1">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/50" />
        <Input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="nav-search-input h-8 max-md:h-10 rounded-lg border-0 pl-8 pr-7 text-sm placeholder:text-muted-foreground/40 focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        {!value && hint}
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={clearLabel}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-0.5 hover:bg-accent max-md:right-0 max-md:p-3"
          >
            <X className="h-3 w-3 text-muted-foreground" />
          </button>
        )}
      </div>
      {actions}
    </div>
  );
}
