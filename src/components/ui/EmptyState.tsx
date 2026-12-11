import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card } from './Card';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <Card className="border-dashed border-slate-800 bg-[#090E1C]/80">
      <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-500/10 text-violet-300">
          <Icon className="h-6 w-6" />
        </div>
        <h3 className="font-display text-base font-semibold text-slate-100">{title}</h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-400 leading-relaxed">{description}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </Card>
  );
}
