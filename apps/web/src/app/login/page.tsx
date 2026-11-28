'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, ArrowLeft, Lock, UserPlus, LogIn } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/components/Providers';
import { Button, Card } from '@/components/ui/Primitives';

const NON_ADMIN_DEMO_ACCOUNTS = [
  { label: 'Policyholder', email: 'policyholder@insurecore.demo', name: 'Elena Vance' },
  { label: 'Insurance Agent', email: 'agent@insurecore.demo', name: 'Julian Mercer' },
  { label: 'Underwriter', email: 'underwriter@insurecore.demo', name: 'Dr. Clara Chen' },
  { label: 'Claims Officer', email: 'claims@insurecore.demo', name: 'Devon Brooks' },
  { label: 'Finance Officer', email: 'finance@insurecore.demo', name: 'Sophia Alverez' },
];

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('1992-05-15');
  const [address, setAddress] = useState('100 Emerald Blvd');
  const [city, setCity] = useState('Seattle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (mode === 'login') {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuth(res);
        router.push('/dashboard');
      } else {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, fullName, dateOfBirth, address, city }),
        });
        setAuth(res);
        router.push('/dashboard');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemoAccount(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('InsureCore!Demo2026');
    setError('');
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1311] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#4B5563] dark:text-stone-400 hover:text-[#064E3B]">
            <ArrowLeft className="w-4 h-4" /> Back to Home
          </Link>
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className="w-5 h-5 text-[#064E3B] dark:text-emerald-400" />
            <span>InsureCore</span>
          </div>
        </div>

        <Card className="p-6 sm:p-8 space-y-6">
          <div className="flex rounded-xl bg-[#F3EFE6] dark:bg-[#1A2B26] p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                mode === 'login' ? 'bg-white dark:bg-[#121E1B] shadow-sm text-[#064E3B] dark:text-emerald-400' : 'text-[#4B5563] dark:text-stone-400'
              }`}
            >
              <LogIn className="w-4 h-4" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                mode === 'register' ? 'bg-white dark:bg-[#121E1B] shadow-sm text-[#064E3B] dark:text-emerald-400' : 'text-[#4B5563] dark:text-stone-400'
              }`}
            >
              <UserPlus className="w-4 h-4" /> Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Taylor"
                    className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Date of Birth</label>
                    <input
                      type="date"
                      required
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">City</label>
                    <input
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Street Address</label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@insurecore.demo"
                className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full py-2.5">
              <Lock className="w-4 h-4" />
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In to InsureCore' : 'Create Policyholder Account'}
            </Button>
          </form>

          {process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' && (
            <div className="pt-4 border-t border-[#E5E0D5] dark:border-[#1F322D] space-y-2.5">
              <div className="text-xs font-semibold text-[#4B5563] dark:text-stone-400">
                Synthetic Demo Role Quick-Fill (Non-Admin):
              </div>
              <div className="flex flex-wrap gap-2">
                {NON_ADMIN_DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemoAccount(acc.email)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#D5CFC2] dark:border-[#2B433D] hover:bg-[#F3EFE6] dark:hover:bg-[#1A2B26] transition"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                Administrator credentials are never exposed publicly; enter them manually if provisioned.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
