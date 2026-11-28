'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  LayoutDashboard,
  FileText,
  FileCheck,
  AlertCircle,
  DollarSign,
  Settings,
  Bell,
  Search,
  LogOut,
  Menu,
  Download,
  Upload,
  CheckCircle,
  XCircle,
  RefreshCw,
  Sun,
  Moon,
  ChevronRight,
  UserCheck,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiFetch, downloadAuthorizedFile } from '@/lib/api';
import { useApp } from '@/components/Providers';
import { AnimatedCounter, Button, Card, StatusBadge } from '@/components/ui/Primitives';

type TabKey = 'overview' | 'quotes' | 'policies' | 'claims' | 'settlements' | 'admin' | 'profile';

const CHART_COLORS = ['#064E3B', '#047857', '#C6A15B', '#1F2937', '#6B7280'];

export default function DashboardPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user, isReady, logout, darkMode, toggleDarkMode } = useApp();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showNotifs, setShowNotifs] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Forms state
  const [quoteProductId, setQuoteProductId] = useState('');
  const [quoteCoverage, setQuoteCoverage] = useState(100000);
  const [quoteDeductible, setQuoteDeductible] = useState(1000);
  const [quoteAge, setQuoteAge] = useState(34);
  const [quoteCustomerId, setQuoteCustomerId] = useState('');

  const [claimPolicyId, setClaimPolicyId] = useState('');
  const [claimPeril, setClaimPeril] = useState('collision');
  const [claimAmount, setClaimAmount] = useState(2500);
  const [claimDate, setClaimDate] = useState(new Date().toISOString().slice(0, 10));
  const [claimDesc, setClaimDesc] = useState('');

  const [kycLastFour, setKycLastFour] = useState('4821');
  const [profileName, setProfileName] = useState('');
  const [profileCity, setProfileCity] = useState('');

  useEffect(() => {
    if (isReady && !user) {
      router.replace('/login');
    } else if (user) {
      setProfileName(user.fullName);
    }
  }, [isReady, user, router]);

  function notify(type: 'success' | 'error', text: string) {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  }

  const dashboardQ = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch('/admin/dashboard'),
    enabled: Boolean(user),
  });

  const productsQ = useQuery({
    queryKey: ['products'],
    queryFn: () => apiFetch('/products'),
    enabled: Boolean(user),
  });

  const quotesQ = useQuery({
    queryKey: ['quotes'],
    queryFn: () => apiFetch('/quotes'),
    enabled: Boolean(user),
  });

  const policiesQ = useQuery({
    queryKey: ['policies'],
    queryFn: () => apiFetch('/policies'),
    enabled: Boolean(user),
  });

  const claimsQ = useQuery({
    queryKey: ['claims'],
    queryFn: () => apiFetch('/claims'),
    enabled: Boolean(user),
  });

  const settlementsQ = useQuery({
    queryKey: ['settlements'],
    queryFn: () => apiFetch('/settlements'),
    enabled: Boolean(user && ['FINANCE_OFFICER', 'ADMIN', 'POLICYHOLDER'].includes(user.role)),
  });

  const adminUsersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch('/admin/users'),
    enabled: Boolean(user && ['ADMIN', 'AGENT'].includes(user.role)),
  });

  const auditLogsQ = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch('/admin/audit-logs'),
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  const integrationEventsQ = useQuery({
    queryKey: ['integration-events'],
    queryFn: () => apiFetch('/integrations/events'),
    enabled: Boolean(user && user.role === 'ADMIN'),
  });

  useEffect(() => {
    const firstProd = productsQ.data?.products?.[0]?.id;
    if (firstProd && !quoteProductId) setQuoteProductId(firstProd);
  }, [productsQ.data, quoteProductId]);

  useEffect(() => {
    const firstPol = policiesQ.data?.policies?.find((p: any) => p.status === 'ACTIVE')?.id;
    if (firstPol && !claimPolicyId) setClaimPolicyId(firstPol);
  }, [policiesQ.data, claimPolicyId]);

  function refreshAll() {
    qc.invalidateQueries();
  }

  // Mutations
  const createQuoteMut = useMutation({
    mutationFn: (submitForUnderwriting: boolean) =>
      apiFetch('/quotes', {
        method: 'POST',
        body: JSON.stringify({
          productId: quoteProductId,
          customerId: quoteCustomerId || undefined,
          coverageAmount: quoteCoverage,
          deductible: quoteDeductible,
          applicantAge: quoteAge,
          submitForUnderwriting,
        }),
      }),
    onSuccess: () => {
      notify('success', 'Quote created with deterministic FastAPI rating.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const underwriteMut = useMutation({
    mutationFn: ({ id, decision, notes }: { id: string; decision: string; notes: string }) =>
      apiFetch(`/quotes/${id}/underwrite`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      }),
    onSuccess: () => {
      notify('success', 'Underwriting decision recorded.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const issuePolicyMut = useMutation({
    mutationFn: (quoteId: string) =>
      apiFetch('/policies/issue', {
        method: 'POST',
        body: JSON.stringify({ quoteId, idempotencyKey: `issue-${quoteId}-${Date.now()}` }),
      }),
    onSuccess: () => {
      notify('success', 'Sandbox payment succeeded and Policy issued!');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const renewPolicyMut = useMutation({
    mutationFn: (policyId: string) => apiFetch(`/policies/${policyId}/renew`, { method: 'POST' }),
    onSuccess: () => {
      notify('success', 'Policy renewed for 12 months.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const createClaimMut = useMutation({
    mutationFn: () =>
      apiFetch('/claims', {
        method: 'POST',
        body: JSON.stringify({
          policyId: claimPolicyId,
          incidentDate: claimDate,
          claimedPeril: claimPeril,
          description: claimDesc,
          claimedAmount: claimAmount,
          idempotencyKey: `clm-${claimPolicyId}-${Date.now()}`,
        }),
      }),
    onSuccess: () => {
      notify('success', 'Claim submitted and validated against policy dates.');
      setClaimDesc('');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const assessClaimMut = useMutation({
    mutationFn: (claimId: string) =>
      apiFetch(`/claims/${claimId}/assess`, {
        method: 'POST',
        body: JSON.stringify({
          notes: 'Verified coverage window, exclusions, and deductible via actuarial engine.',
          includeAiAdvisory: true,
        }),
      }),
    onSuccess: () => {
      notify('success', 'Claim assessed with FastAPI & advisory summary.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const decideClaimMut = useMutation({
    mutationFn: ({ id, decision, reason }: { id: string; decision: 'APPROVE' | 'REJECT'; reason: string }) =>
      apiFetch(`/claims/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      }),
    onSuccess: () => {
      notify('success', 'Claim decision finalized.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const appealClaimMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/claims/${id}/appeals`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      notify('success', 'Appeal submitted for Claims Officer review.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const settleClaimMut = useMutation({
    mutationFn: (claimId: string) =>
      apiFetch('/settlements', {
        method: 'POST',
        body: JSON.stringify({ claimId, idempotencyKey: `settle-${claimId}-${Date.now()}` }),
      }),
    onSuccess: () => {
      notify('success', 'Settlement disbursed idempotently.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  const kycMut = useMutation({
    mutationFn: () =>
      apiFetch('/integrations/kyc/verify', {
        method: 'POST',
        body: JSON.stringify({ documentLastFour: kycLastFour }),
      }),
    onSuccess: () => {
      notify('success', 'Sandbox KYC identity verified.');
      refreshAll();
    },
    onError: (e: Error) => notify('error', e.message),
  });

  async function handleFileUpload(claimId: string, file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('claimId', claimId);
    try {
      await apiFetch('/documents/upload', { method: 'POST', body: fd });
      notify('success', `Uploaded ${file.name} (SHA-256 verified).`);
      refreshAll();
    } catch (e) {
      notify('error', (e as Error).message);
    }
  }

  const navItems = useMemo(() => {
    if (!user) return [];
    const items: Array<{ key: TabKey; label: string; icon: any }> = [
      { key: 'overview', label: 'Overview', icon: LayoutDashboard },
      { key: 'quotes', label: 'Quotes & Underwriting', icon: FileText },
      { key: 'policies', label: 'Policies', icon: FileCheck },
      { key: 'claims', label: 'Claims & Appeals', icon: AlertCircle },
    ];
    if (['FINANCE_OFFICER', 'ADMIN', 'POLICYHOLDER'].includes(user.role)) {
      items.push({ key: 'settlements', label: 'Settlements & Ledger', icon: DollarSign });
    }
    if (user.role === 'ADMIN') {
      items.push({ key: 'admin', label: 'Governance & System', icon: Activity });
    }
    items.push({ key: 'profile', label: 'Profile & KYC', icon: Settings });
    return items;
  }, [user]);

  if (!isReady || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] dark:bg-[#0B1311]">
        <div className="text-sm font-medium text-[#064E3B] animate-pulse">Loading InsureCore Workspace...</div>
      </div>
    );
  }

  const kpis = dashboardQ.data?.kpis ?? {};
  const notifications = dashboardQ.data?.notifications ?? [];
  const unreadCount = notifications.filter((n: any) => !n.isRead).length;

  const filteredQuotes = (quotesQ.data?.quotes ?? []).filter((q: any) => {
    const matchQ =
      !searchQuery ||
      q.quoteNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.product?.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchS = statusFilter === 'ALL' || q.status === statusFilter;
    return matchQ && matchS;
  });

  const filteredPolicies = (policiesQ.data?.policies ?? []).filter((p: any) => {
    const matchQ =
      !searchQuery ||
      p.policyNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.product?.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchS = statusFilter === 'ALL' || p.status === statusFilter;
    return matchQ && matchS;
  });

  const filteredClaims = (claimsQ.data?.claims ?? []).filter((c: any) => {
    const matchQ =
      !searchQuery ||
      c.claimNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.claimedPeril.toLowerCase().includes(searchQuery.toLowerCase());
    const matchS = statusFilter === 'ALL' || c.status === statusFilter;
    return matchQ && matchS;
  });

  return (
    <div className="min-h-screen flex bg-[#FAF8F5] dark:bg-[#0B1311] text-[#111827] dark:text-[#F3F4F6]">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'w-64' : 'w-20'
        } hidden md:flex flex-col bg-[#064E3B] text-[#FAF8F5] transition-all duration-200 border-r border-[#C6A15B]/20`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 font-bold">
            <ShieldCheck className="w-6 h-6 text-[#D4AF37] shrink-0" />
            {sidebarOpen && <span>InsureCore</span>}
          </div>
          <button onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Toggle sidebar" className="p-1.5 rounded-lg hover:bg-white/10">
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => { setActiveTab(item.key); setStatusFilter('ALL'); }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active ? 'bg-[#C6A15B] text-[#111827] font-semibold' : 'text-emerald-100 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          {sidebarOpen && (
            <div className="px-3 py-2 rounded-xl bg-white/10 text-xs">
              <div className="font-semibold truncate">{user.fullName}</div>
              <div className="text-[#D4AF37] font-mono text-[11px]">{user.role}</div>
            </div>
          )}
          <button
            onClick={() => { logout(); router.push('/login'); }}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-emerald-100 hover:bg-red-500/20 transition"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {sidebarOpen && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 px-4 sm:px-6 border-b border-[#E5E0D5] dark:border-[#1F322D] bg-white/80 dark:bg-[#121E1B]/80 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[#4B5563] dark:text-stone-400">
            <span className="font-semibold text-[#064E3B] dark:text-emerald-400">InsureCore</span>
            <ChevronRight className="w-4 h-4" />
            <span className="capitalize font-medium text-[#111827] dark:text-white">{activeTab}</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative hidden sm:block">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-stone-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search policy, quote, claim..."
                className="pl-9 pr-3 py-1.5 rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent text-sm w-56"
              />
            </div>

            <button
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-[#E5E0D5] dark:border-[#1F322D]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4 text-[#064E3B]" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifs(!showNotifs)}
                aria-label="Notifications"
                className="p-2 rounded-xl border border-[#E5E0D5] dark:border-[#1F322D] relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#C6A15B] text-[#111827] text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E5E0D5] dark:border-[#1F322D] bg-white dark:bg-[#121E1B] shadow-xl p-4 z-50 space-y-2">
                  <div className="font-bold text-sm">Notifications</div>
                  {notifications.length === 0 ? (
                    <div className="text-xs text-stone-500">No notifications yet.</div>
                  ) : (
                    notifications.slice(0, 5).map((n: any) => (
                      <div key={n.id} className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311] text-xs space-y-1">
                        <div className="font-semibold">{n.title}</div>
                        <div className="text-stone-500">{n.message}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="md:hidden flex overflow-x-auto gap-2 px-4 py-2 border-b border-[#E5E0D5] dark:border-[#1F322D] bg-white dark:bg-[#121E1B]">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setActiveTab(item.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activeTab === item.key ? 'bg-[#064E3B] text-white' : 'bg-[#F3EFE6] dark:bg-[#1A2B26]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Toast */}
        {toast && (
          <div
            className={`mx-6 mt-4 p-3 rounded-xl text-sm font-medium border ${
              toast.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-600/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-500/10 border-red-600/30 text-red-800 dark:text-red-300'
            }`}
          >
            {toast.text}
          </div>
        )}

        <main className="p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-5">
                  <div className="text-xs font-semibold text-[#4B5563] dark:text-stone-400">Active Policies</div>
                  <div className="text-3xl font-bold mt-2 text-[#064E3B] dark:text-emerald-400">
                    <AnimatedCounter value={kpis.activePolicies ?? 0} />
                  </div>
                  <div className="text-xs text-stone-500 mt-1">Total issued: {kpis.totalPolicies ?? 0}</div>
                </Card>
                <Card className="p-5" delay={0.05}>
                  <div className="text-xs font-semibold text-[#4B5563] dark:text-stone-400">Premium Collected</div>
                  <div className="text-3xl font-bold mt-2">
                    <AnimatedCounter value={kpis.totalPremiumCollected ?? 0} prefix="$" decimals={2} />
                  </div>
                  <div className="text-xs text-stone-500 mt-1">Pending quotes: {kpis.pendingQuotes ?? 0}</div>
                </Card>
                <Card className="p-5" delay={0.1}>
                  <div className="text-xs font-semibold text-[#4B5563] dark:text-stone-400">Claims Filed</div>
                  <div className="text-3xl font-bold mt-2">
                    <AnimatedCounter value={kpis.totalClaims ?? 0} />
                  </div>
                  <div className="text-xs text-stone-500 mt-1">
                    Approved: {kpis.approvedClaims ?? 0} · Settled: {kpis.settledClaims ?? 0}
                  </div>
                </Card>
                <Card className="p-5" delay={0.15}>
                  <div className="text-xs font-semibold text-[#4B5563] dark:text-stone-400">Settlements Paid</div>
                  <div className="text-3xl font-bold mt-2 text-[#C6A15B]">
                    <AnimatedCounter value={kpis.totalSettledPaid ?? 0} prefix="$" decimals={2} />
                  </div>
                  <div className="text-xs text-stone-500 mt-1">Rejected claims: {kpis.rejectedClaims ?? 0}</div>
                </Card>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="p-6">
                  <h3 className="font-bold text-base mb-4">Policy Premium Distribution by Line</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashboardQ.data?.policyDistribution ?? []}>
                        <XAxis dataKey="category" stroke="#6B7280" fontSize={12} />
                        <YAxis stroke="#6B7280" fontSize={12} />
                        <Tooltip />
                        <Bar dataKey="premium" fill="#064E3B" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="p-6">
                  <h3 className="font-bold text-base mb-4">Claims Resolution Breakdown</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={dashboardQ.data?.claimOutcomes ?? []}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={85}
                          label
                        >
                          {(dashboardQ.data?.claimOutcomes ?? []).map((_: any, idx: number) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="p-6 space-y-3">
                  <h3 className="font-bold text-base">Upcoming Policy Renewals (90 Days)</h3>
                  {(dashboardQ.data?.expiringPolicies ?? []).length === 0 ? (
                    <p className="text-xs text-stone-500">No policies expiring in the next 90 days.</p>
                  ) : (
                    (dashboardQ.data?.expiringPolicies ?? []).map((p: any) => (
                      <div key={p.id} className="flex items-center justify-between p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311] text-sm">
                        <div>
                          <div className="font-semibold">{p.policyNumber} · {p.product.name}</div>
                          <div className="text-xs text-stone-500">Expires {p.expiryDate.slice(0, 10)}</div>
                        </div>
                        <Button variant="outline" onClick={() => renewPolicyMut.mutate(p.id)}>
                          <RefreshCw className="w-3.5 h-3.5" /> Renew
                        </Button>
                      </div>
                    ))
                  )}
                </Card>

                <Card className="p-6 space-y-3">
                  <h3 className="font-bold text-base">Recent Audit Activity</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {(dashboardQ.data?.recentActivity ?? []).map((a: any) => (
                      <div key={a.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311]">
                        <div>
                          <span className="font-mono font-semibold text-[#064E3B] dark:text-emerald-400">{a.action}</span>
                          <span className="text-stone-500 ml-2">({a.entityType})</span>
                        </div>
                        <span className="text-stone-400">{new Date(a.createdAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          )}

          {/* QUOTES & UNDERWRITING TAB */}
          {activeTab === 'quotes' && (
            <div className="space-y-6">
              {['POLICYHOLDER', 'AGENT', 'ADMIN'].includes(user.role) && (
                <Card className="p-6 space-y-4">
                  <h3 className="font-bold text-lg">Create New Insurance Quote</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Product</label>
                      <select
                        value={quoteProductId}
                        onChange={(e) => setQuoteProductId(e.target.value)}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      >
                        {(productsQ.data?.products ?? []).map((p: any) => (
                          <option key={p.id} value={p.id}>{p.name} ({p.category})</option>
                        ))}
                      </select>
                    </div>
                    {user.role !== 'POLICYHOLDER' && (
                      <div>
                        <label className="block text-xs font-semibold mb-1">Customer</label>
                        <select
                          value={quoteCustomerId}
                          onChange={(e) => setQuoteCustomerId(e.target.value)}
                          className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                        >
                          <option value="">Select customer...</option>
                          {(adminUsersQ.data?.users ?? [])
                            .filter((u: any) => u.customerProfile)
                            .map((u: any) => (
                              <option key={u.id} value={u.customerProfile.id}>{u.fullName}</option>
                            ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold mb-1">Coverage ($)</label>
                      <input
                        type="number"
                        value={quoteCoverage}
                        onChange={(e) => setQuoteCoverage(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Deductible ($)</label>
                      <input
                        type="number"
                        value={quoteDeductible}
                        onChange={(e) => setQuoteDeductible(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Applicant Age</label>
                      <input
                        type="number"
                        value={quoteAge}
                        onChange={(e) => setQuoteAge(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button disabled={createQuoteMut.isPending || !quoteProductId} onClick={() => createQuoteMut.mutate(true)}>
                      Calculate & Submit for Underwriting
                    </Button>
                    <Button variant="outline" disabled={createQuoteMut.isPending || !quoteProductId} onClick={() => createQuoteMut.mutate(false)}>
                      Save as Draft
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-bold text-lg">Quotes & Underwriting Queue</h3>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-1.5 text-xs"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PENDING_UNDERWRITING">Pending Underwriting</option>
                    <option value="APPROVED">Approved</option>
                    <option value="CONVERTED">Converted</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase text-stone-500 border-b border-[#E5E0D5] dark:border-[#1F322D]">
                      <tr>
                        <th className="py-3 pr-4">Quote #</th>
                        <th className="py-3 pr-4">Product</th>
                        <th className="py-3 pr-4">Applicant</th>
                        <th className="py-3 pr-4">Coverage</th>
                        <th className="py-3 pr-4">Premium</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E0D5] dark:divide-[#1F322D]">
                      {filteredQuotes.map((q: any) => (
                        <tr key={q.id}>
                          <td className="py-3 pr-4 font-mono font-semibold">{q.quoteNumber}</td>
                          <td className="py-3 pr-4">{q.product?.name}</td>
                          <td className="py-3 pr-4">{q.customer?.user?.fullName}</td>
                          <td className="py-3 pr-4">${Number(q.coverageAmount).toLocaleString()}</td>
                          <td className="py-3 pr-4 font-semibold">${q.totalPremium}</td>
                          <td className="py-3 pr-4"><StatusBadge status={q.status} /></td>
                          <td className="py-3 text-right space-x-2 whitespace-nowrap">
                            <Button
                              variant="outline"
                              onClick={() => downloadAuthorizedFile(`/quotes/${q.id}/pdf`, `Quote-${q.quoteNumber}.pdf`)}
                            >
                              <Download className="w-3.5 h-3.5" /> PDF
                            </Button>
                            {q.status === 'PENDING_UNDERWRITING' && ['UNDERWRITER', 'ADMIN'].includes(user.role) && (
                              <>
                                <Button
                                  onClick={() =>
                                    underwriteMut.mutate({ id: q.id, decision: 'APPROVE', notes: 'Eligibility and risk profile approved.' })
                                  }
                                >
                                  Approve
                                </Button>
                                <Button
                                  variant="danger"
                                  onClick={() =>
                                    underwriteMut.mutate({ id: q.id, decision: 'REJECT', notes: 'Risk threshold exceeded.' })
                                  }
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {q.status === 'APPROVED' && ['POLICYHOLDER', 'AGENT', 'ADMIN'].includes(user.role) && (
                              <Button variant="secondary" disabled={issuePolicyMut.isPending} onClick={() => issuePolicyMut.mutate(q.id)}>
                                Pay & Issue Policy
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* POLICIES TAB */}
          {activeTab === 'policies' && (
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg">Issued Policies</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase text-stone-500 border-b border-[#E5E0D5] dark:border-[#1F322D]">
                    <tr>
                      <th className="py-3 pr-4">Policy #</th>
                      <th className="py-3 pr-4">Product</th>
                      <th className="py-3 pr-4">Coverage</th>
                      <th className="py-3 pr-4">Term Dates</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Documents & Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E0D5] dark:divide-[#1F322D]">
                    {filteredPolicies.map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-3 pr-4 font-mono font-semibold">{p.policyNumber}</td>
                        <td className="py-3 pr-4">{p.product?.name}</td>
                        <td className="py-3 pr-4">${Number(p.coverageAmount).toLocaleString()} (Ded: ${p.deductible})</td>
                        <td className="py-3 pr-4 text-xs">
                          {p.effectiveDate.slice(0, 10)} → {p.expiryDate.slice(0, 10)}
                        </td>
                        <td className="py-3 pr-4"><StatusBadge status={p.status} /></td>
                        <td className="py-3 text-right space-x-2 whitespace-nowrap">
                          <Button
                            variant="outline"
                            onClick={() => downloadAuthorizedFile(`/policies/${p.id}/pdf?type=certificate`, `Certificate-${p.policyNumber}.pdf`)}
                          >
                            <Download className="w-3.5 h-3.5" /> Certificate
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => downloadAuthorizedFile(`/policies/${p.id}/pdf?type=receipt`, `Receipt-${p.policyNumber}.pdf`)}
                          >
                            Receipt
                          </Button>
                          <Button variant="outline" onClick={() => renewPolicyMut.mutate(p.id)}>
                            Renew
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* CLAIMS & APPEALS TAB */}
          {activeTab === 'claims' && (
            <div className="space-y-6">
              {['POLICYHOLDER', 'AGENT', 'ADMIN'].includes(user.role) && (
                <Card className="p-6 space-y-4">
                  <h3 className="font-bold text-lg">Submit a New Insurance Claim</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Active Policy</label>
                      <select
                        value={claimPolicyId}
                        onChange={(e) => setClaimPolicyId(e.target.value)}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      >
                        {(policiesQ.data?.policies ?? []).map((p: any) => (
                          <option key={p.id} value={p.id}>{p.policyNumber} ({p.product?.category})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Incident Date</label>
                      <input
                        type="date"
                        value={claimDate}
                        onChange={(e) => setClaimDate(e.target.value)}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Claimed Peril</label>
                      <input
                        value={claimPeril}
                        onChange={(e) => setClaimPeril(e.target.value)}
                        placeholder="collision / inpatient_surgery"
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Claimed Amount ($)</label>
                      <input
                        type="number"
                        value={claimAmount}
                        onChange={(e) => setClaimAmount(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Incident Description</label>
                    <textarea
                      rows={2}
                      value={claimDesc}
                      onChange={(e) => setClaimDesc(e.target.value)}
                      placeholder="Describe what happened, location, and supporting facts..."
                      className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <Button disabled={createClaimMut.isPending || !claimPolicyId} onClick={() => createClaimMut.mutate()}>
                    Submit Claim
                  </Button>
                </Card>
              )}

              <Card className="p-6 space-y-4">
                <h3 className="font-bold text-lg">Claims Processing & Evidence</h3>
                <div className="space-y-4">
                  {filteredClaims.map((c: any) => (
                    <div key={c.id} className="p-4 rounded-2xl border border-[#E5E0D5] dark:border-[#1F322D] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono font-bold">{c.claimNumber}</span>
                            <StatusBadge status={c.status} />
                            <span className="text-xs text-stone-500">Policy {c.policy?.policyNumber}</span>
                          </div>
                          <div className="text-xs text-stone-500 mt-1">
                            Peril: <span className="font-semibold">{c.claimedPeril}</span> · Incident: {c.incidentDate.slice(0, 10)} · Claimed: ${c.claimedAmount} · Eligible: {c.eligibleAmount ? `$${c.eligibleAmount}` : 'Pending'}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            onClick={() => downloadAuthorizedFile(`/claims/${c.id}/pdf?type=receipt`, `Claim-${c.claimNumber}.pdf`)}
                          >
                            <Download className="w-3.5 h-3.5" /> Receipt PDF
                          </Button>
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] text-xs font-medium cursor-pointer hover:bg-[#F3EFE6] dark:hover:bg-[#1A2B26]">
                            <Upload className="w-3.5 h-3.5" /> Upload Evidence
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => handleFileUpload(c.id, e.target.files?.[0])}
                            />
                          </label>

                          {['CLAIMS_OFFICER', 'ADMIN'].includes(user.role) &&
                            ['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED'].includes(c.status) && (
                              <Button onClick={() => assessClaimMut.mutate(c.id)}>Run Assessment</Button>
                            )}

                          {['CLAIMS_OFFICER', 'ADMIN'].includes(user.role) && c.status === 'ASSESSED' && (
                            <>
                              <Button
                                onClick={() =>
                                  decideClaimMut.mutate({ id: c.id, decision: 'APPROVE', reason: 'Coverage, dates, and evidence verified.' })
                                }
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> Approve
                              </Button>
                              <Button
                                variant="danger"
                                onClick={() =>
                                  decideClaimMut.mutate({ id: c.id, decision: 'REJECT', reason: 'Insufficient supporting evidence.' })
                                }
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </Button>
                            </>
                          )}

                          {c.status === 'REJECTED' && ['POLICYHOLDER', 'ADMIN'].includes(user.role) && (
                            <Button
                              variant="secondary"
                              onClick={() =>
                                appealClaimMut.mutate({ id: c.id, reason: 'Requesting secondary review with updated repair documentation.' })
                              }
                            >
                              Submit Appeal
                            </Button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-[#4B5563] dark:text-stone-300">{c.description}</p>

                      {c.assessments?.[0]?.aiAdvisorySummary && (
                        <div className="p-2.5 rounded-xl bg-emerald-900/5 dark:bg-emerald-500/10 text-xs text-[#064E3B] dark:text-emerald-300">
                          {c.assessments[0].aiAdvisorySummary}
                        </div>
                      )}

                      {c.documents?.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {c.documents.map((d: any) => (
                            <button
                              key={d.id}
                              onClick={() => downloadAuthorizedFile(`/documents/${d.id}/download`, d.fileName)}
                              className="text-xs px-2.5 py-1 rounded-lg bg-[#F3EFE6] dark:bg-[#1A2B26] hover:underline flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" /> {d.fileName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {/* SETTLEMENTS TAB */}
          {activeTab === 'settlements' && (
            <div className="space-y-6">
              {['FINANCE_OFFICER', 'ADMIN'].includes(user.role) && (
                <Card className="p-6 space-y-4">
                  <h3 className="font-bold text-lg">Claims Approved & Ready for Settlement</h3>
                  {(settlementsQ.data?.readyClaims ?? []).length === 0 ? (
                    <p className="text-xs text-stone-500">All approved claims have been settled.</p>
                  ) : (
                    (settlementsQ.data?.readyClaims ?? []).map((c: any) => (
                      <div key={c.id} className="flex items-center justify-between p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311]">
                        <div>
                          <div className="font-mono font-bold">{c.claimNumber} · ${c.eligibleAmount}</div>
                          <div className="text-xs text-stone-500">
                            {c.customer?.user?.fullName} · Policy {c.policy?.policyNumber}
                          </div>
                        </div>
                        <Button disabled={settleClaimMut.isPending} onClick={() => settleClaimMut.mutate(c.id)}>
                          Disburse Payout
                        </Button>
                      </div>
                    ))
                  )}
                </Card>
              )}

              <Card className="p-6 space-y-4">
                <h3 className="font-bold text-lg">Disbursed Settlements Ledger</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase text-stone-500 border-b border-[#E5E0D5] dark:border-[#1F322D]">
                      <tr>
                        <th className="py-3 pr-4">Payout Ref</th>
                        <th className="py-3 pr-4">Claim #</th>
                        <th className="py-3 pr-4">Amount</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E0D5] dark:divide-[#1F322D]">
                      {(settlementsQ.data?.settlements ?? []).map((s: any) => (
                        <tr key={s.id}>
                          <td className="py-3 pr-4 font-mono font-semibold">{s.payoutRef}</td>
                          <td className="py-3 pr-4">{s.claim?.claimNumber}</td>
                          <td className="py-3 pr-4 font-bold">${s.amount} {s.currency}</td>
                          <td className="py-3 pr-4"><StatusBadge status={s.status} /></td>
                          <td className="py-3 text-right">
                            <Button
                              variant="outline"
                              onClick={() => downloadAuthorizedFile(`/settlements/${s.id}/pdf`, `Settlement-${s.payoutRef}.pdf`)}
                            >
                              <Download className="w-3.5 h-3.5" /> Receipt PDF
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* ADMIN TAB */}
          {activeTab === 'admin' && user.role === 'ADMIN' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-lg">System Governance & Audit Trails</h3>
                <Button onClick={() => downloadAuthorizedFile('/admin/report/pdf', 'InsureCore-Analytics-Report.pdf')}>
                  <Download className="w-4 h-4" /> Download Analytics Report PDF
                </Button>
              </div>

              <Card className="p-6 space-y-3">
                <h4 className="font-bold text-base">Users & Role Access</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase text-stone-500 border-b">
                      <tr>
                        <th className="py-2 pr-4">Name</th>
                        <th className="py-2 pr-4">Email</th>
                        <th className="py-2 pr-4">Role</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E0D5] dark:divide-[#1F322D]">
                      {(adminUsersQ.data?.users ?? []).map((u: any) => (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-4 font-medium">{u.fullName}</td>
                          <td className="py-2.5 pr-4 text-xs font-mono">{u.email}</td>
                          <td className="py-2.5 pr-4"><StatusBadge status={u.role} /></td>
                          <td className="py-2.5">{u.isActive ? 'Active' : 'Suspended'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="p-6 space-y-3">
                <h4 className="font-bold text-base">Integration Events (Webhooks / KYC)</h4>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {(integrationEventsQ.data?.events ?? []).map((ev: any) => (
                    <div key={ev.id} className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311] text-xs flex justify-between">
                      <div>
                        <span className="font-mono font-semibold">{ev.provider}</span> · {ev.eventType}
                      </div>
                      <StatusBadge status={ev.status} />
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-6 space-y-3">
                <h4 className="font-bold text-base">Immutable Audit Log</h4>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(auditLogsQ.data?.logs ?? []).map((log: any) => (
                    <div key={log.id} className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1311] text-xs flex justify-between">
                      <div>
                        <span className="font-mono font-bold text-[#064E3B] dark:text-emerald-400">{log.action}</span>
                        <span className="ml-2 text-stone-500">{log.actor?.email || log.actorRole} · {log.entityType}</span>
                      </div>
                      <span className="text-stone-400">{new Date(log.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {/* PROFILE & KYC TAB */}
          {activeTab === 'profile' && (
            <div className="grid md:grid-cols-2 gap-6">
              <Card className="p-6 space-y-4">
                <h3 className="font-bold text-lg">Account Profile</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Full Name</label>
                    <input
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">City</label>
                    <input
                      value={profileCity}
                      onChange={(e) => setProfileCity(e.target.value)}
                      placeholder="Seattle"
                      className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <Button
                    onClick={async () => {
                      try {
                        await apiFetch('/auth/me', {
                          method: 'PATCH',
                          body: JSON.stringify({ fullName: profileName, city: profileCity || undefined }),
                        });
                        notify('success', 'Profile updated.');
                      } catch (e) {
                        notify('error', (e as Error).message);
                      }
                    }}
                  >
                    Save Profile
                  </Button>
                </div>
              </Card>

              <Card className="p-6 space-y-4">
                <h3 className="font-bold text-lg flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#064E3B]" /> Sandbox KYC Verification
                </h3>
                <p className="text-xs text-stone-500">
                  Simulated identity verification for policyholder onboarding (synthetic last 4 digits only).
                </p>
                <div className="flex gap-3">
                  <input
                    maxLength={4}
                    value={kycLastFour}
                    onChange={(e) => setKycLastFour(e.target.value)}
                    className="w-28 rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2 text-sm font-mono"
                  />
                  <Button disabled={kycMut.isPending} onClick={() => kycMut.mutate()}>
                    Verify Identity
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
