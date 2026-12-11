import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '@/firebase/config';
import { fetchUserProfile, logoutUser } from '@/firebase/auth';
import { fetchTeamById } from '@/services/teamService';
import type { TeamRecord, UserProfile } from '@/types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  team: TeamRecord | null;
  loading: boolean;
  isOffline: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [team, setTeam] = useState<TeamRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const loadUserAndTeam = useCallback(async (user: FirebaseUser | null) => {
    if (!user) {
      setProfile(null);
      setTeam(null);
      return;
    }

    try {
      const tokenResult = await user.getIdTokenResult();
      const userDoc = await fetchUserProfile(user.uid);
      const isTokenAdmin =
        tokenResult.claims.admin === true || tokenResult.claims.role === 'admin';

      const resolvedProfile: UserProfile | null = userDoc
        ? {
            ...userDoc,
            role: isTokenAdmin ? 'admin' : userDoc.role,
          }
        : isTokenAdmin
        ? {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || 'Admin',
            role: 'admin',
            disabled: false,
          }
        : null;

      setProfile(resolvedProfile);

      if (resolvedProfile?.role === 'team' && resolvedProfile.teamId) {
        const teamData = await fetchTeamById(resolvedProfile.teamId);
        setTeam(teamData);
      } else {
        setTeam(null);
      }
    } catch {
      setProfile(null);
      setTeam(null);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await loadUserAndTeam(user);
      setLoading(false);
    });

    return () => unsub();
  }, [loadUserAndTeam]);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadUserAndTeam(firebaseUser);
    }
  }, [firebaseUser, loadUserAndTeam]);

  const signOut = useCallback(async () => {
    await logoutUser();
    setProfile(null);
    setTeam(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        team,
        loading,
        isOffline,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
