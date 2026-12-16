import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { loginWithEmail, registerTeamAccount } from '@/firebase/auth';
import { fetchContestSettings } from '@/services/contestService';
import type { ContestSettings } from '@/types';
import { Logo } from '@/components/shared/Logo';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function LandingLoginPage() {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [contest, setContest] = useState<ContestSettings | null>(null);
  const [loading, setLoading] = useState(false);

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [teamName, setTeamName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [participant2, setParticipant2] = useState('');
  const [participant3, setParticipant3] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  useEffect(() => {
    fetchContestSettings().then(setContest).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (firebaseUser && profile) {
      navigate(profile.role === 'admin' ? '/admin' : '/team', { replace: true });
    }
  }, [firebaseUser, profile, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      await loginWithEmail(email, password);
      await refreshProfile();
      showToast('Signed in successfully', { variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials.';
      showToast('Sign in failed', { description: msg, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || !collegeName.trim() || !captainName.trim() || !regEmail.trim()) {
      showToast('Missing details', {
        description: 'Please complete all team registration fields.',
        variant: 'warning',
      });
      return;
    }
    if (regPassword.length < 6) {
      showToast('Weak password', {
        description: 'Password must be at least 6 characters.',
        variant: 'warning',
      });
      return;
    }

    setLoading(true);
    try {
      await registerTeamAccount({
        email: regEmail,
        password: regPassword,
        teamName,
        collegeName,
        captainName,
        participants: {
          participant1: captainName,
          participant2,
          participant3,
        },
      });
      await refreshProfile();
      showToast('Team registered!', {
        description: `Welcome to PROMPT WARS, ${teamName}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create team account.';
      showToast('Registration failed', { description: msg, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060913] arena-grid-bg text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-[#060913]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-4">
          <Logo />
          <div className="flex items-center gap-3">
            <Link
              to="/leaderboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300 transition-colors"
            >
              <Trophy className="h-3.5 w-3.5 text-cyan-400" />
              <span>Leaderboard</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero & Auth Split */}
      <main className="mx-auto flex-1 w-full max-w-7xl px-4 sm:px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left: Competition Presentation */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/35 bg-violet-500/10 px-3.5 py-1.5 text-xs font-medium text-violet-300">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            <span>Intercollegiate Prompt Engineering Championship</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
            Master the Prompt.
            <br />
            <span className="bg-gradient-to-r from-violet-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent">
              Command the Arena.
            </span>
          </h1>

          <p className="max-w-2xl text-base sm:text-lg text-slate-300 leading-relaxed">
            {contest?.tagline ||
              'Submit your ChatGPT shared conversations across competitive rounds. Our extraction engine automatically structures every user prompt and AI output for blind, rubric-driven judging.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="rounded-2xl border border-slate-800/90 bg-[#0C1222]/85 p-4">
              <Layers className="h-5 w-5 text-violet-400 mb-2.5" />
              <h3 className="font-display text-sm font-semibold text-white">Multi-Link Extraction</h3>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Submit one or multiple ChatGPT share URLs per round with automatic turn sequencing.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#0C1222]/85 p-4">
              <Cpu className="h-5 w-5 text-cyan-400 mb-2.5" />
              <h3 className="font-display text-sm font-semibold text-white">Verified Transcripts</h3>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Preview every extracted prompt, code block, and AI output before locking your submission.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#0C1222]/85 p-4">
              <ShieldCheck className="h-5 w-5 text-emerald-400 mb-2.5" />
              <h3 className="font-display text-sm font-semibold text-white">Isolated & Auditable</h3>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Role-enforced security rules keep every team&apos;s prompts strictly confidential.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Prompt Sprint
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Reverse Prompt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Prompt Overload
            </span>
          </div>
        </motion.div>

        {/* Right: Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <div className="rounded-3xl border border-slate-800 bg-[#0B1120]/95 p-6 sm:p-8 shadow-2xl">
            <div className="mb-6 flex rounded-xl border border-slate-800 bg-[#060913] p-1">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold uppercase tracking-wider transition-all ${
                  mode === 'login'
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Arena Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold uppercase tracking-wider transition-all ${
                  mode === 'register'
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Register Team
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-white">
                    Access Your Portal
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Sign in with your Team or Organizer credentials. Your role routes automatically.
                  </p>
                </div>

                <Input
                  label="Email Address"
                  type="email"
                  required
                  placeholder="team@college.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <Input
                  label="Password"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                <Button type="submit" loading={loading} className="w-full" size="lg">
                  <span>Enter Arena</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-900/40 px-3.5 py-2.5 text-[11px] text-slate-400">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span>
                    Secured by Firebase Auth &amp; Firestore Role Rules. Never share your ChatGPT login credentials.
                  </span>
                </div>
              </form>
            ) : contest?.allowSelfRegistration === false ? (
              <div className="py-8 text-center space-y-3">
                <Lock className="h-9 w-9 text-amber-400 mx-auto" />
                <h3 className="font-display text-base font-semibold text-white">
                  Registration Closed
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Team self-registration is currently disabled by organizers. Use the credentials issued to your team to sign in.
                </p>
                <Button variant="outline" size="sm" onClick={() => setMode('login')}>
                  Back to Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-white">
                    Register Competing Team
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Create your team&apos;s isolated workspace for PROMPT WARS.
                  </p>
                </div>

                <Input
                  label="Team Name"
                  required
                  placeholder="e.g. Prompt Architects"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="College / Institution"
                    required
                    placeholder="e.g. NIT Trichy"
                    value={collegeName}
                    onChange={(e) => setCollegeName(e.target.value)}
                  />
                  <Input
                    label="Participant 1 (Captain)"
                    required
                    placeholder="Full name"
                    value={captainName}
                    onChange={(e) => setCaptainName(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Participant 2 (Optional)"
                    placeholder="Member 2 name"
                    value={participant2}
                    onChange={(e) => setParticipant2(e.target.value)}
                  />
                  <Input
                    label="Participant 3 (Optional)"
                    placeholder="Member 3 name"
                    value={participant3}
                    onChange={(e) => setParticipant3(e.target.value)}
                  />
                </div>

                <Input
                  label="Captain Email"
                  type="email"
                  required
                  placeholder="captain@college.edu"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                />

                <Input
                  label="Password"
                  type="password"
                  required
                  placeholder="Minimum 6 characters"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                />

                <Button type="submit" loading={loading} className="w-full" size="lg">
                  <span>Create Team Account</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
