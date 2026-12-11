import { Cpu } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Logo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/40 bg-gradient-to-br from-violet-600/30 via-slate-900 to-cyan-500/20 shadow-glow">
        <Cpu className="h-5 w-5 text-cyan-300" />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-cyan-400 shadow-glow-cyan" />
      </div>
      {!compact && (
        <div className="leading-none">
          <span className="font-display text-base font-bold tracking-wider text-white">
            PROMPT <span className="text-cyan-400">WARS</span>
          </span>
          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-400">
            AI Arena
          </p>
        </div>
      )}
    </div>
  );
}
