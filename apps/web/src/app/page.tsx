'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  HeartPulse,
  Car,
  Umbrella,
  Plane,
  Home as HomeIcon,
  Calculator,
  CheckCircle2,
  ArrowRight,
  ChevronDown,
  Lock,
  FileCheck2,
  Scale,
  Sun,
  Moon,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/components/Providers';
import { Button, Card } from '@/components/ui/Primitives';

const PRODUCTS = [
  {
    code: 'HEALTH',
    name: 'Health Premier',
    icon: HeartPulse,
    range: '$10k – $1.5M Coverage',
    desc: 'Inpatient, surgical, preventive care, and nationwide PPO network protection.',
  },
  {
    code: 'MOTOR',
    name: 'Vanguard Motor',
    icon: Car,
    range: '$5k – $300k Coverage',
    desc: 'Comprehensive collision, theft, liability, and 24/7 roadside assistance.',
  },
  {
    code: 'LIFE',
    name: 'Legacy Term Life',
    icon: Umbrella,
    range: '$25k – $5M Coverage',
    desc: 'Level-term family protection with accelerated terminal illness rider.',
  },
  {
    code: 'TRAVEL',
    name: 'Voyager Global',
    icon: Plane,
    range: '$2k – $300k Coverage',
    desc: 'Emergency medical evacuation, trip cancellation, and baggage protection.',
  },
  {
    code: 'HOME',
    name: 'Sovereign Estate',
    icon: HomeIcon,
    range: '$25k – $3.5M Coverage',
    desc: 'Dwelling structure, personal property, natural perils, and liability coverage.',
  },
];

const FAQS = [
  {
    q: 'How are InsureCore premiums calculated?',
    a: 'All premiums are computed deterministically by our Python FastAPI actuarial engine using fixed-point Decimal arithmetic and versioned rating rules (v1.1.0), never by an LLM or approximate floats.',
  },
  {
    q: 'How does InsureCore prevent duplicate claim payouts?',
    a: 'Every claim follows a strict server-side state machine with optimistic version locking, PostgreSQL transactions, idempotency keys, and a unique database constraint on claim settlements.',
  },
  {
    q: 'Is this platform using real personal or payment data?',
    a: 'No. InsureCore is a synthetic-data educational enterprise demonstration using sandbox payment, KYC, and notification integrations.',
  },
  {
    q: 'Can I download official policy and settlement PDFs?',
    a: 'Yes. Authorized users can generate and download Quotation PDFs, Policy Certificates, Payment Receipts, Claim Assessment Reports, and Settlement Receipts.',
  },
];

export default function LandingPage() {
  const { darkMode, toggleDarkMode, user } = useApp();
  const reduceMotion = useReducedMotion();

  const [category, setCategory] = useState<'HEALTH' | 'MOTOR' | 'LIFE' | 'TRAVEL' | 'HOME'>('HEALTH');
  const [coverageAmount, setCoverageAmount] = useState(150000);
  const [deductible, setDeductible] = useState(1000);
  const [applicantAge, setApplicantAge] = useState(34);
  const [riskTier, setRiskTier] = useState<'LOW' | 'STANDARD' | 'ELEVATED'>('STANDARD');
  const [quoteResult, setQuoteResult] = useState<any>(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  async function handleCalculateQuote(e: React.FormEvent) {
    e.preventDefault();
    setCalcLoading(true);
    setCalcError('');
    try {
      const data = await apiFetch('/quotes/preview', {
        method: 'POST',
        body: JSON.stringify({
          category,
          coverageAmount,
          deductible: category === 'LIFE' ? 0 : deductible,
          termMonths: 12,
          applicantAge,
          riskTier,
          priorClaimsCount: 0,
        }),
      });
      setQuoteResult(data.calculation);
    } catch (err) {
      setCalcError((err as Error).message);
    } finally {
      setCalcLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] dark:bg-[#0B1311] text-[#111827] dark:text-[#F3F4F6]">
      {/* Synthetic Demo Banner */}
      <div className="bg-[#064E3B] text-[#FAF8F5] text-xs py-2 px-4 text-center border-b border-[#C6A15B]/30">
        <span className="font-semibold text-[#D4AF37]">SYNTHETIC ENTERPRISE DEMO:</span> All policies, claims, KYC checks, and payouts use synthetic data and sandbox integrations.
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#FAF8F5]/90 dark:bg-[#0B1311]/90 border-b border-[#E5E0D5] dark:border-[#1F322D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
            <div className="w-9 h-9 rounded-xl bg-[#064E3B] flex items-center justify-center text-[#D4AF37] shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span>
              Insure<span className="text-[#047857] dark:text-emerald-400">Core</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B5563] dark:text-stone-300">
            <a href="#products" className="hover:text-[#064E3B] dark:hover:text-emerald-400 transition">Products</a>
            <a href="#calculator" className="hover:text-[#064E3B] dark:hover:text-emerald-400 transition">Quote Engine</a>
            <a href="#workflow" className="hover:text-[#064E3B] dark:hover:text-emerald-400 transition">How It Works</a>
            <a href="#faq" className="hover:text-[#064E3B] dark:hover:text-emerald-400 transition">FAQ</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-[#E5E0D5] dark:border-[#1F322D] hover:bg-[#F3EFE6] dark:hover:bg-[#1A2B26]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4 text-[#064E3B]" />}
            </button>
            {user ? (
              <Link href="/dashboard">
                <Button>Open Dashboard <ArrowRight className="w-4 h-4" /></Button>
              </Link>
            ) : (
              <>
                <Link href="/login" className="hidden sm:block">
                  <Button variant="outline">Sign In</Button>
                </Link>
                <Link href="/login?mode=register">
                  <Button>Get Started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#064E3B]/10 dark:bg-emerald-500/15 border border-[#064E3B]/20 text-xs font-semibold text-[#064E3B] dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-[#C6A15B]" />
              Enterprise Policy, Underwriting & Claims Infrastructure
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
              Precision Underwriting.{' '}
              <span className="text-[#064E3B] dark:text-emerald-400">Zero-Leakage</span> Claims.
            </h1>
            <p className="text-lg text-[#4B5563] dark:text-stone-300 max-w-2xl leading-relaxed">
              InsureCore unifies deterministic Python Decimal rating, traceable underwriting, idempotent sandbox settlements, and immutable audit governance in one modern insurance platform.
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <a href="#calculator">
                <Button className="px-6 py-3 text-base">
                  <Calculator className="w-4 h-4" /> Calculate Live Quote
                </Button>
              </a>
              <Link href="/login">
                <Button variant="outline" className="px-6 py-3 text-base">
                  Role-Based Demo Portal <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-[#E5E0D5] dark:border-[#1F322D]">
              <div>
                <div className="text-2xl font-bold text-[#064E3B] dark:text-emerald-400">6 Roles</div>
                <div className="text-xs text-[#4B5563] dark:text-stone-400">Server-enforced RBAC</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-[#064E3B] dark:text-emerald-400">Decimal</div>
                <div className="text-xs text-[#4B5563] dark:text-stone-400">FastAPI Actuarial Engine</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-[#064E3B] dark:text-emerald-400">100%</div>
                <div className="text-xs text-[#4B5563] dark:text-stone-400">Idempotent Settlements</div>
              </div>
            </div>
          </motion.div>

          {/* Hero Visual Card */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="rounded-3xl bg-[#064E3B] text-[#FAF8F5] p-7 shadow-xl border border-[#C6A15B]/30 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">Live Policy Ledger</div>
                  <div className="text-xl font-bold mt-1">Emerald Shield Premier</div>
                </div>
                <div className="px-3 py-1 rounded-full bg-emerald-400/20 text-emerald-200 text-xs font-semibold">
                  RULE v1.1.0
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-xs text-emerald-200">Coverage Limit</div>
                  <div className="text-xl font-bold mt-1">$150,000.00</div>
                </div>
                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-xs text-emerald-200">Annual Deductible</div>
                  <div className="text-xl font-bold mt-1">$1,000.00</div>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
                  <span>Incident date & exclusion rule verification</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-[#D4AF37]" />
                  <span>Optimistic locking & unique settlement constraint</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <FileCheck2 className="w-4 h-4 text-[#D4AF37]" />
                  <span>Instant PDF certificates & assessment reports</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Product Categories */}
      <section id="products" className="py-16 bg-[#F3EFE6]/60 dark:bg-[#0E1815] border-y border-[#E5E0D5] dark:border-[#1F322D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="text-3xl font-bold tracking-tight">Five Regulated Insurance Lines</h2>
            <p className="text-[#4B5563] dark:text-stone-400 mt-2">
              Each product line enforces configurable coverage bounds, deductibles, age eligibility, and explicit exclusions.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {PRODUCTS.map((p, idx) => {
              const Icon = p.icon;
              return (
                <Card key={p.code} delay={idx * 0.05} className="p-5 flex flex-col justify-between hover:border-[#064E3B]/50 transition">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#064E3B]/10 dark:bg-emerald-500/15 flex items-center justify-center text-[#064E3B] dark:text-emerald-400 mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-base">{p.name}</h3>
                    <div className="text-xs font-semibold text-[#C6A15B] mt-1">{p.range}</div>
                    <p className="text-xs text-[#4B5563] dark:text-stone-400 mt-2.5 leading-relaxed">{p.desc}</p>
                  </div>
                  <a
                    href="#calculator"
                    onClick={() => setCategory(p.code as any)}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#064E3B] dark:text-emerald-400 hover:underline"
                  >
                    Price this line <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive Quote Calculator */}
      <section id="calculator" className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="text-xs font-bold uppercase tracking-widest text-[#C6A15B]">Live FastAPI Actuarial Engine</div>
            <h2 className="text-3xl font-bold tracking-tight">Interactive Quote Calculator</h2>
            <p className="text-[#4B5563] dark:text-stone-400 leading-relaxed">
              Test our deterministic Python Decimal rating engine in real time. Every calculation applies explicit rule versions, risk-tier multipliers, deductible discounts, and statutory tax.
            </p>
            <div className="rounded-2xl border border-[#E5E0D5] dark:border-[#1F322D] p-4 bg-white dark:bg-[#121E1B] text-xs space-y-2">
              <div className="font-semibold text-[#064E3B] dark:text-emerald-400 flex items-center gap-2">
                <Scale className="w-4 h-4" /> Actuarial Integrity Guarantee
              </div>
              <p className="text-[#4B5563] dark:text-stone-400">
                Quotes are validated against product eligibility bounds on the server. Sign in as a Policyholder or Agent to save quotes and submit for underwriting.
              </p>
            </div>
          </div>

          <Card className="lg:col-span-7 p-6 sm:p-8">
            <form onSubmit={handleCalculateQuote} className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Insurance Line</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2.5 text-sm"
                >
                  <option value="HEALTH">Health Insurance</option>
                  <option value="MOTOR">Motor Insurance</option>
                  <option value="LIFE">Life Insurance</option>
                  <option value="TRAVEL">Travel Insurance</option>
                  <option value="HOME">Home Insurance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Risk Tier</label>
                <select
                  value={riskTier}
                  onChange={(e) => setRiskTier(e.target.value as any)}
                  className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2.5 text-sm"
                >
                  <option value="LOW">Low Risk (-12%)</option>
                  <option value="STANDARD">Standard Risk (Base)</option>
                  <option value="ELEVATED">Elevated Risk (+28%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Coverage Amount (USD)</label>
                <input
                  type="number"
                  min={2000}
                  max={5000000}
                  step={1000}
                  value={coverageAmount}
                  onChange={(e) => setCoverageAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Deductible (USD)</label>
                <input
                  type="number"
                  min={0}
                  max={25000}
                  step={100}
                  disabled={category === 'LIFE'}
                  value={category === 'LIFE' ? 0 : deductible}
                  onChange={(e) => setDeductible(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2.5 text-sm disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Applicant Age</label>
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={applicantAge}
                  onChange={(e) => setApplicantAge(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent px-3 py-2.5 text-sm"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={calcLoading} className="w-full py-2.5">
                  {calcLoading ? 'Calculating...' : 'Calculate Premium'}
                </Button>
              </div>
            </form>

            {calcError && (
              <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-300">
                {calcError}
              </div>
            )}

            {quoteResult && (
              <div className="mt-6 pt-6 border-t border-[#E5E0D5] dark:border-[#1F322D] grid sm:grid-cols-2 gap-4">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[#4B5563] dark:text-stone-400">Rule Version</span>
                    <span className="font-mono font-semibold">{quoteResult.rule_version}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B5563] dark:text-stone-400">Base Premium</span>
                    <span>${quoteResult.base_premium}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B5563] dark:text-stone-400">Risk Adjustment</span>
                    <span>${quoteResult.risk_adjustment}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B5563] dark:text-stone-400">Deductible Discount</span>
                    <span className="text-emerald-700 dark:text-emerald-400">-${quoteResult.deductible_discount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#4B5563] dark:text-stone-400">Statutory Tax</span>
                    <span>${quoteResult.tax_amount}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-[#064E3B] text-[#FAF8F5] p-5 flex flex-col justify-between">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-[#D4AF37]">Total Annual Premium</div>
                    <div className="text-3xl font-bold mt-1">${quoteResult.total_premium}</div>
                    <div className="text-xs text-emerald-200 mt-1">
                      ${quoteResult.monthly_installment}/mo · Risk Score: {quoteResult.risk_score}/100
                    </div>
                  </div>
                  <Link href="/login" className="mt-4">
                    <Button variant="secondary" className="w-full">Proceed to Application</Button>
                  </Link>
                </div>
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* How Insurance Works */}
      <section id="workflow" className="py-16 bg-[#F3EFE6]/60 dark:bg-[#0E1815] border-y border-[#E5E0D5] dark:border-[#1F322D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight mb-10">End-to-End Policy & Claims Lifecycle</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: '01', title: 'Quote & Rating', desc: 'Deterministic Python Decimal calculation with explicit rule versions and eligibility checks.' },
              { step: '02', title: 'Underwriting & Issue', desc: 'Underwriters review risk indicators, request info or approve, followed by idempotent sandbox payment.' },
              { step: '03', title: 'Claims & Evidence', desc: 'Policyholders submit claims with date/peril validation and upload SHA-256 verified evidence.' },
              { step: '04', title: 'Assessment & Payout', desc: 'Claims Officers assess deductibles and approve; Finance Officers disburse unique settlements.' },
            ].map((item) => (
              <Card key={item.step} className="p-6 space-y-2">
                <div className="text-xs font-mono font-bold text-[#C6A15B]">STEP {item.step}</div>
                <h3 className="font-bold text-lg">{item.title}</h3>
                <p className="text-sm text-[#4B5563] dark:text-stone-400 leading-relaxed">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-16 max-w-4xl mx-auto px-4 sm:px-6 w-full">
        <h2 className="text-3xl font-bold tracking-tight mb-8 text-center">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((f, i) => (
            <Card key={i} className="overflow-hidden">
              <button
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="w-full px-6 py-4 text-left flex items-center justify-between font-semibold text-sm sm:text-base"
              >
                <span>{f.q}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === i && (
                <div className="px-6 pb-4 text-sm text-[#4B5563] dark:text-stone-400 leading-relaxed">{f.a}</div>
              )}
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-[#111827] text-stone-300 py-10 border-t border-[#1F322D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-white">
            <ShieldCheck className="w-4 h-4 text-[#D4AF37]" /> InsureCore Enterprise Platform
          </div>
          <div className="flex gap-6">
            <a href="#products" className="hover:text-white">Products</a>
            <a href="#calculator" className="hover:text-white">Quote Engine</a>
            <Link href="/login" className="hover:text-white">Portal Login</Link>
          </div>
          <div className="text-stone-400">Synthetic Educational Demonstration · Never processes real PHI or payments</div>
        </div>
      </footer>
    </div>
  );
}
