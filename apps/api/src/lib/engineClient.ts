import { env } from '../config/env';
import { logError } from './logger';

export interface EngineQuoteInput {
  category: string;
  coverage_amount: string;
  deductible: string;
  term_months: number;
  applicant_age: number;
  risk_tier: string;
  prior_claims_count: number;
  rule_version?: string;
}

export interface EngineQuoteResult {
  rule_version: string;
  category: string;
  eligible: boolean;
  eligibility_reasons: string[];
  base_premium: string;
  risk_adjustment: string;
  deductible_discount: string;
  term_factor: string;
  subtotal_premium: string;
  tax_amount: string;
  total_premium: string;
  monthly_installment: string;
  risk_score: number;
  risk_indicators: string[];
}

export interface EngineClaimCalcInput {
  category: string;
  coverage_limit: string;
  deductible: string;
  claimed_amount: string;
  prior_paid_on_policy: string;
  policy_effective_date: string;
  policy_expiry_date: string;
  incident_date: string;
  policy_status: string;
  claimed_peril?: string;
}

export interface EngineClaimCalcResult {
  eligible: boolean;
  rule_version: string;
  rejection_reasons: string[];
  claimed_amount: string;
  remaining_coverage: string;
  deductible_applied: string;
  eligible_claim_amount: string;
  recommended_settlement_amount: string;
}

async function callEngine<T>(path: string, body: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.ENGINE_TIMEOUT_MS);
  try {
    const res = await fetch(`${env.ENGINE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Engine error ${res.status}: ${errText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function calculateQuoteViaEngine(input: EngineQuoteInput): Promise<EngineQuoteResult> {
  try {
    return await callEngine<EngineQuoteResult>('/api/v1/engine/quote', input);
  } catch (err) {
    logError('engine_quote_fallback', { error: (err as Error).message });
    throw new Error('Actuarial engine unavailable for quote calculation');
  }
}

export async function calculateClaimViaEngine(input: EngineClaimCalcInput): Promise<EngineClaimCalcResult> {
  try {
    return await callEngine<EngineClaimCalcResult>('/api/v1/engine/claim-calculation', input);
  } catch (err) {
    logError('engine_claim_fallback', { error: (err as Error).message });
    throw new Error('Actuarial engine unavailable for claim calculation');
  }
}

export async function fetchAnalyticsFromEngine(records: unknown[]) {
  const [summary, anomalies] = await Promise.all([
    callEngine('/api/v1/analytics/claims-summary', records),
    callEngine('/api/v1/analytics/anomalies', records),
  ]);
  return { summary, anomalies };
}
