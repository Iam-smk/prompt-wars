import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Award,
  ClipboardCheck,
  Download,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareCode,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/shared/Logo';
import { cn } from '@/utils/cn';

const ADMIN_NAV = [
  { to: '/admin', label: 'Control Room', icon: LayoutDashboard, end: true },
  { to: '/admin/teams', label: 'Teams', icon: Users },
  { to: '/admin/rounds', label: 'Rounds & Rubrics', icon: Layers },
  { to: '/admin/submissions', label: 'Submissions', icon: FileText },
  { to: '/admin/viewer', label: 'Conversation Viewer', icon: MessageSquareCode },
  { to: '/admin/evaluate', label: 'Evaluation / Marking', icon: ClipboardCheck },
  { to: '/admin/scores', label: 'All Members Score', icon: Award },
  { to: '/admin/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/admin/reports', label: 'Reports & Export', icon: Download },
  { to: '/admin/settings', label: 'Admin Settings', icon: Settings },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile, signOut, isOffline } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="overflow-y-auto">
        <div className="flex items-center justify-between px-2 pb-4 border-b border-slate-800/80">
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

        <div className="mt-4 rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-cyan-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Organizer Console</span>
          </div>
          <p className="mt-1 font-display text-sm font-semibold text-white truncate">
            {profile?.displayName || 'Admin'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 truncate">{profile?.email}</p>
        </div>

        <nav className="mt-4 space-y-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-800/80 pt-3 mt-3">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060913] arena-grid-bg flex">
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800/80 bg-[#080D1B]/95 backdrop-blur-md sticky top-0 h-screen">
        {SidebarContent}
      </aside>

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

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#060913]/85 px-4 sm:px-6 py-3 backdrop-blur-md lg:hidden">
          <Logo compact />
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-cyan-300">ADMIN</span>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white"
              aria-label="Open admin menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-center gap-2">
            <WifiOff className="h-4 w-4" />
            <span>Offline mode detected. Firestore updates will resume when reconnected.</span>
          </div>
        )}

        <motion.main
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}
