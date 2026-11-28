import { env } from '../config/env';

export interface AdvisoryResult {
  usedGemini: boolean;
  advisoryOnly: true;
  summary: string;
}

/**
 * Optional Gemini AI advisory helper.
 * Never makes final claim approvals, policy decisions, or authoritative financial calculations.
 * Falls back cleanly when GEMINI_API_KEY is not configured.
 */
export async function generateClaimAdvisorySummary(input: {
  claimNumber: string;
  category: string;
  claimedPeril: string;
  claimedAmount: string;
  description: string;
  documentCount: number;
}): Promise<AdvisoryResult> {
  const fallbackSummary = `Advisory Summary (Deterministic Fallback): Claim ${input.claimNumber} (${input.category}) for peril "${input.claimedPeril}" claiming $${input.claimedAmount} with ${input.documentCount} attached document(s). Claims Officer must verify coverage dates, exclusions, and evidence before decision.`;

  if (!env.GEMINI_API_KEY) {
    return { usedGemini: false, advisoryOnly: true, summary: fallbackSummary };
  }

  try {
    const prompt = [
      'You are an insurance claims assistant providing an advisory-only summary.',
      'Do NOT approve, reject, or calculate binding payouts.',
      `Claim: ${input.claimNumber}, Category: ${input.category}, Peril: ${input.claimedPeril}, Amount: $${input.claimedAmount}, Docs: ${input.documentCount}.`,
      `Description: ${input.description}`,
      'Provide a concise 2-sentence factual summary and checklist for the Claims Officer.',
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );

    if (!res.ok) {
      return { usedGemini: false, advisoryOnly: true, summary: fallbackSummary };
    }
    const data = (await res.json()) as any;
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return {
      usedGemini: Boolean(text),
      advisoryOnly: true,
      summary: text ? `[Gemini Advisory] ${text.trim()}` : fallbackSummary,
    };
  } catch {
    return { usedGemini: false, advisoryOnly: true, summary: fallbackSummary };
  }
}
