import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Menu,
  Send,
  UserCircle2,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/shared/Logo';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { cn } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/team', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/team/submit', label: 'Submit Conversations', icon: Send },
  { to: '/team/submissions', label: 'My Submissions', icon: FileCheck2 },
  { to: '/team/profile', label: 'Profile', icon: UserCircle2 },
];

export function TeamLayout({ children }: { children: React.ReactNode }) {
  const { team, profile, signOut, isOffline } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between px-2 pb-5 border-b border-slate-800/80">
          <Logo />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Team Card */}
        <div className="mt-4 rounded-xl border border-violet-500/25 bg-violet-500/10 p-3 flex items-center gap-3">
          <TeamLogo
            teamName={team?.teamName}
            logoId={team?.logoId}
            size={42}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-mono uppercase tracking-widest text-violet-300">
              Team Arena Pass
            </p>
            <p className="mt-0.5 font-display text-sm font-semibold text-white truncate">
              {team?.teamName || profile?.displayName || 'Participant'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-cyan-300 truncate">
              {team?.teamCode || team?.teamId || 'No Team Linked'}
            </p>
          </div>
        </div>

        {/* Nav Links */}
        <nav className="mt-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-violet-600/20 text-white border border-violet-500/40 shadow-glow'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-800/80 pt-4">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060913] arena-grid-bg flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800/80 bg-[#080D1B]/95 backdrop-blur-md sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#080D1B] border-r border-slate-800 h-full">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#060913]/85 px-4 sm:px-6 py-3 backdrop-blur-md lg:hidden">
          <Logo compact />
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-300 truncate max-w-[140px]">
              {team?.teamName}
            </span>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-center gap-2">
            <WifiOff className="h-4 w-4" />
            <span>You appear to be offline. Changes may not sync until connection returns.</span>
          </div>
        )}

        <motion.main
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}
