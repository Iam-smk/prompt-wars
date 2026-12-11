import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserRole } from '@/types';
import { Button } from '@/components/ui/Button';

interface ProtectedRouteProps {
  requiredRole: UserRole;
  children: React.ReactNode;
}

export function ProtectedRoute({ requiredRole, children }: ProtectedRouteProps) {
  const { firebaseUser, profile, team, loading, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060913] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-full border-2 border-violet-500 border-t-cyan-400 animate-spin" />
          <p className="text-xs font-mono uppercase tracking-widest text-slate-400">
            Verifying Arena Credentials...
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (profile.disabled || (profile.role === 'team' && team?.status === 'disabled')) {
    return (
      <div className="min-h-screen bg-[#060913] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0C1222] p-6 text-center">
          <ShieldAlert className="h-10 w-10 text-rose-400 mx-auto mb-3" />
          <h1 className="font-display text-lg font-semibold text-white">Account Disabled</h1>
          <p className="mt-2 text-sm text-slate-400">
            This team or user account has been disabled by competition organizers. Contact an admin if you believe this is an error.
          </p>
          <Button variant="outline" className="mt-5" onClick={() => signOut()}>
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  if (profile.role !== requiredRole) {
    return (
      <Navigate
        to={profile.role === 'admin' ? '/admin' : '/team'}
        replace
      />
    );
  }

  return <>{children}</>;
}
