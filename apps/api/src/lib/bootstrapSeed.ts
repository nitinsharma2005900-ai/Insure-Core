import bcrypt from 'bcryptjs';
import {
  ClaimStatus,
  PaymentStatus,
  PolicyStatus,
  ProductCategory,
  QuoteStatus,
  Role,
  SettlementStatus,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from './prisma';

let seedPromise: Promise<void> | null = null;

/**
 * Ensures the Neon/cloud database is populated with synthetic demo records on first boot
 * if and only if no users exist yet. Never deletes or overwrites existing records.
 */
export async function ensureBootstrapSeed(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const existingCount = await prisma.user.count();
    if (existingCount > 0) return;

    const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || 'InsureCore!Demo2026';
    const passwordHash = await bcrypt.hash(defaultPassword, 10);

    const usersData = [
      { email: 'policyholder@insurecore.demo', fullName: 'Elena Vance', role: Role.POLICYHOLDER, phone: '+1-555-0101' },
      { email: 'policyholder2@insurecore.demo', fullName: 'Marcus Sterling', role: Role.POLICYHOLDER, phone: '+1-555-0102' },
      { email: 'agent@insurecore.demo', fullName: 'Julian Mercer', role: Role.AGENT, phone: '+1-555-0103' },
      { email: 'underwriter@insurecore.demo', fullName: 'Dr. Clara Chen', role: Role.UNDERWRITER, phone: '+1-555-0104' },
      { email: 'claims@insurecore.demo', fullName: 'Devon Brooks', role: Role.CLAIMS_OFFICER, phone: '+1-555-0105' },
      { email: 'finance@insurecore.demo', fullName: 'Sophia Alverez', role: Role.FINANCE_OFFICER, phone: '+1-555-0106' },
      { email: 'admin@insurecore.local', fullName: 'Arthur Pendelton', role: Role.ADMIN, phone: '+1-555-0100' },
    ];

    const users: Record<string, any> = {};
    for (const u of usersData) {
      users[u.email] = await prisma.user.upsert({
        where: { email: u.email },
        update: {},
        create: { ...u, passwordHash },
      });
    }

    const customer1 = await prisma.customer.upsert({
      where: { userId: users['policyholder@insurecore.demo'].id },
      update: {},
      create: {
        userId: users['policyholder@insurecore.demo'].id,
        assignedAgentId: users['agent@insurecore.demo'].id,
        dateOfBirth: new Date('1991-04-12'),
        nationalIdMasked: '***-**-4821',
        kycStatus: VerificationStatus.VERIFIED,
        address: '420 Emerald Way, Suite 8B',
        city: 'Seattle',
        country: 'US',
        riskTier: 'STANDARD',
      },
    });

    const customer2 = await prisma.customer.upsert({
      where: { userId: users['policyholder2@insurecore.demo'].id },
      update: {},
      create: {
        userId: users['policyholder2@insurecore.demo'].id,
        assignedAgentId: users['agent@insurecore.demo'].id,
        dateOfBirth: new Date('1984-09-23'),
        nationalIdMasked: '***-**-7734',
        kycStatus: VerificationStatus.VERIFIED,
        address: '118 Ivory Plaza',
        city: 'Austin',
        country: 'US',
        riskTier: 'LOW',
      },
    });

    await prisma.ruleVersion.upsert({
      where: { version: 'v1.0.0' },
      update: {},
      create: {
        version: 'v1.0.0',
        description: 'Initial InsureCore actuarial rating & eligibility ruleset',
        effectiveFrom: new Date('2025-01-01'),
        isActive: false,
        rulesConfig: { taxEnabled: true, maxDeductibleDiscountPct: 0.18 },
      },
    });

    const ruleV11 = await prisma.ruleVersion.upsert({
      where: { version: 'v1.1.0' },
      update: {},
      create: {
        version: 'v1.1.0',
        description: '2026 calibrated rating ruleset with updated health & motor risk bands',
        effectiveFrom: new Date('2026-01-01'),
        isActive: true,
        rulesConfig: { taxEnabled: true, maxDeductibleDiscountPct: 0.18 },
      },
    });

    const productsData = [
      {
        code: 'HLT-PREM-2026',
        name: 'Emerald Shield Health Premier',
        category: ProductCategory.HEALTH,
        description: 'Comprehensive inpatient, outpatient, surgical, and preventive care coverage.',
        baseRate: '19.2500',
        taxRate: '0.0500',
        minCoverage: '10000.00',
        maxCoverage: '1500000.00',
        minDeductible: '250.00',
        maxDeductible: '15000.00',
        minAge: 18,
        maxAge: 80,
        exclusions: ['cosmetic_surgery', 'experimental_treatment', 'pre_existing_waiting_period', 'self_inflicted_injury'],
        coverageTerms: { network: 'Nationwide PPO', preventiveCare: '100% covered', emergencyRoom: 'Covered' },
      },
      {
        code: 'MTR-COMP-2026',
        name: 'Vanguard Motor Comprehensive',
        category: ProductCategory.MOTOR,
        description: 'Full collision, comprehensive theft, third-party liability, and roadside assistance.',
        baseRate: '25.5000',
        taxRate: '0.0800',
        minCoverage: '5000.00',
        maxCoverage: '300000.00',
        minDeductible: '250.00',
        maxDeductible: '5000.00',
        minAge: 18,
        maxAge: 80,
        exclusions: ['driving_under_influence', 'unlicensed_driver', 'commercial_racing', 'wear_and_tear'],
        coverageTerms: { roadsideAssistance: '24/7', rentalCar: 'Up to $75/day', glassRepair: '$0 deductible' },
      },
      {
        code: 'LIF-TERM-2026',
        name: 'Legacy Horizon Term Life',
        category: ProductCategory.LIFE,
        description: 'Guaranteed level-term life protection with accelerated terminal illness benefit.',
        baseRate: '9.0000',
        taxRate: '0.0200',
        minCoverage: '25000.00',
        maxCoverage: '5000000.00',
        minDeductible: '0.00',
        maxDeductible: '0.00',
        minAge: 18,
        maxAge: 70,
        exclusions: ['fraudulent_disclosure', 'suicide_within_two_years', 'war_and_terrorism'],
        coverageTerms: { levelTerm: '10-30 years', convertible: true, terminalIllnessRider: 'Included' },
      },
      {
        code: 'TRV-GLOB-2026',
        name: 'Voyager Global Travel Guard',
        category: ProductCategory.TRAVEL,
        description: 'International medical emergency, trip cancellation, evacuation, and baggage protection.',
        baseRate: '12.5000',
        taxRate: '0.0500',
        minCoverage: '2000.00',
        maxCoverage: '300000.00',
        minDeductible: '100.00',
        maxDeductible: '2500.00',
        minAge: 1,
        maxAge: 85,
        exclusions: ['travel_against_medical_advice', 'extreme_adventure_sports', 'unattended_baggage'],
        coverageTerms: { medicalEvacuation: 'Included', tripDelay: 'After 6 hours', baggageDelay: 'After 12 hours' },
      },
      {
        code: 'HOM-EST-2026',
        name: 'Sovereign Home & Estate',
        category: ProductCategory.HOME,
        description: 'Dwelling structure, personal property, natural peril, and personal liability protection.',
        baseRate: '8.1000',
        taxRate: '0.0600',
        minCoverage: '25000.00',
        maxCoverage: '3500000.00',
        minDeductible: '500.00',
        maxDeductible: '25000.00',
        minAge: 18,
        maxAge: 95,
        exclusions: ['intentional_damage', 'gradual_deterioration', 'nuclear_hazard', 'unoccupied_over_60_days'],
        coverageTerms: { replacementCost: true, lossOfUse: 'Up to 24 months', personalLiability: '$500,000' },
      },
    ];

    const products: Record<string, any> = {};
    for (const p of productsData) {
      products[p.code] = await prisma.insuranceProduct.upsert({
        where: { code: p.code },
        update: {},
        create: p,
      });
    }

    const quote1 = await prisma.quote.upsert({
      where: { quoteNumber: 'QT-2026-1001' },
      update: {},
      create: {
        quoteNumber: 'QT-2026-1001',
        customerId: customer1.id,
        productId: products['HLT-PREM-2026'].id,
        ruleVersionId: ruleV11.id,
        agentId: users['agent@insurecore.demo'].id,
        underwriterId: users['underwriter@insurecore.demo'].id,
        coverageAmount: '150000.00',
        deductible: '1000.00',
        termMonths: 12,
        applicantAge: 35,
        riskTier: 'STANDARD',
        priorClaimsCount: 0,
        basePremium: '2887.50',
        riskAdjustment: '0.00',
        deductibleDiscount: '34.65',
        taxAmount: '142.64',
        totalPremium: '2995.49',
        riskScore: 40,
        riskIndicators: [],
        status: QuoteStatus.CONVERTED,
        underwritingNotes: 'Standard health profile verified. Approved.',
        validUntil: new Date('2027-01-01'),
      },
    });

    const quote2 = await prisma.quote.upsert({
      where: { quoteNumber: 'QT-2026-1002' },
      update: {},
      create: {
        quoteNumber: 'QT-2026-1002',
        customerId: customer1.id,
        productId: products['MTR-COMP-2026'].id,
        ruleVersionId: ruleV11.id,
        agentId: users['agent@insurecore.demo'].id,
        underwriterId: users['underwriter@insurecore.demo'].id,
        coverageAmount: '60000.00',
        deductible: '500.00',
        termMonths: 12,
        applicantAge: 35,
        riskTier: 'STANDARD',
        priorClaimsCount: 0,
        basePremium: '1530.00',
        riskAdjustment: '0.00',
        deductibleDiscount: '27.54',
        taxAmount: '120.20',
        totalPremium: '1622.66',
        riskScore: 40,
        riskIndicators: [],
        status: QuoteStatus.CONVERTED,
        underwritingNotes: 'Clean driving record. Approved.',
        validUntil: new Date('2027-01-01'),
      },
    });

    await prisma.quote.upsert({
      where: { quoteNumber: 'QT-2026-1003' },
      update: {},
      create: {
        quoteNumber: 'QT-2026-1003',
        customerId: customer2.id,
        productId: products['HOM-EST-2026'].id,
        ruleVersionId: ruleV11.id,
        agentId: users['agent@insurecore.demo'].id,
        coverageAmount: '450000.00',
        deductible: '2500.00',
        termMonths: 12,
        applicantAge: 42,
        riskTier: 'LOW',
        priorClaimsCount: 0,
        basePremium: '3645.00',
        riskAdjustment: '-437.40',
        deductibleDiscount: '65.61',
        taxAmount: '188.52',
        totalPremium: '3330.51',
        riskScore: 20,
        riskIndicators: [],
        status: QuoteStatus.PENDING_UNDERWRITING,
        validUntil: new Date('2027-03-01'),
      },
    });

    const policy1 = await prisma.policy.upsert({
      where: { policyNumber: 'POL-2026-8801' },
      update: {},
      create: {
        policyNumber: 'POL-2026-8801',
        quoteId: quote1.id,
        customerId: customer1.id,
        productId: products['HLT-PREM-2026'].id,
        coverageAmount: '150000.00',
        deductible: '1000.00',
        totalPremium: '2995.49',
        totalPaidOut: '0.00',
        effectiveDate: new Date('2026-01-01'),
        expiryDate: new Date('2026-12-31'),
        status: PolicyStatus.ACTIVE,
        exclusions: products['HLT-PREM-2026'].exclusions,
      },
    });

    const policy2 = await prisma.policy.upsert({
      where: { policyNumber: 'POL-2026-8802' },
      update: {},
      create: {
        policyNumber: 'POL-2026-8802',
        quoteId: quote2.id,
        customerId: customer1.id,
        productId: products['MTR-COMP-2026'].id,
        coverageAmount: '60000.00',
        deductible: '500.00',
        totalPremium: '1622.66',
        totalPaidOut: '3700.00',
        effectiveDate: new Date('2026-02-01'),
        expiryDate: new Date('2027-01-31'),
        status: PolicyStatus.ACTIVE,
        exclusions: products['MTR-COMP-2026'].exclusions,
      },
    });

    await prisma.payment.upsert({
      where: { idempotencyKey: 'seed-pay-pol1' },
      update: {},
      create: {
        policyId: policy1.id,
        amount: '2995.49',
        currency: 'USD',
        providerRef: 'SBX-PAY-10001',
        idempotencyKey: 'seed-pay-pol1',
        status: PaymentStatus.SUCCEEDED,
        paidAt: new Date('2026-01-01T10:00:00Z'),
      },
    });

    await prisma.payment.upsert({
      where: { idempotencyKey: 'seed-pay-pol2' },
      update: {},
      create: {
        policyId: policy2.id,
        amount: '1622.66',
        currency: 'USD',
        providerRef: 'SBX-PAY-10002',
        idempotencyKey: 'seed-pay-pol2',
        status: PaymentStatus.SUCCEEDED,
        paidAt: new Date('2026-02-01T11:30:00Z'),
      },
    });

    const claimSettled = await prisma.claim.upsert({
      where: { claimNumber: 'CLM-2026-5001' },
      update: {},
      create: {
        claimNumber: 'CLM-2026-5001',
        policyId: policy2.id,
        customerId: customer1.id,
        assignedOfficerId: users['claims@insurecore.demo'].id,
        incidentDate: new Date('2026-06-12'),
        claimedPeril: 'collision',
        description: 'Rear bumper and sensor assembly collision damage at intersection.',
        claimedAmount: '4200.00',
        eligibleAmount: '3700.00',
        status: ClaimStatus.SETTLED,
        completenessOk: true,
        decisionReason: 'Verified repair invoice and police report. Deductible $500 applied.',
        idempotencyKey: 'seed-clm-5001',
        version: 4,
      },
    });

    await prisma.settlement.upsert({
      where: { claimId: claimSettled.id },
      update: {},
      create: {
        claimId: claimSettled.id,
        processedById: users['finance@insurecore.demo'].id,
        amount: '3700.00',
        currency: 'USD',
        payoutRef: 'SBX-SET-90001',
        idempotencyKey: 'seed-set-5001',
        status: SettlementStatus.PAID,
        settledAt: new Date('2026-06-20T14:15:00Z'),
      },
    });

    const claimApproved = await prisma.claim.upsert({
      where: { claimNumber: 'CLM-2026-5002' },
      update: {},
      create: {
        claimNumber: 'CLM-2026-5002',
        policyId: policy1.id,
        customerId: customer1.id,
        assignedOfficerId: users['claims@insurecore.demo'].id,
        incidentDate: new Date('2026-09-18'),
        claimedPeril: 'inpatient_surgery',
        description: 'Orthopedic outpatient surgical procedure and diagnostic imaging.',
        claimedAmount: '6400.00',
        eligibleAmount: '5400.00',
        status: ClaimStatus.APPROVED,
        completenessOk: true,
        decisionReason: 'Medical records verified. $1,000 annual deductible applied.',
        idempotencyKey: 'seed-clm-5002',
        version: 3,
      },
    });

    await prisma.claimAssessment.create({
      data: {
        claimId: claimApproved.id,
        officerId: users['claims@insurecore.demo'].id,
        coverageVerified: true,
        exclusionClear: true,
        dateEligible: true,
        calculatedEligible: '5400.00',
        notes: 'Hospital invoice itemized and verified against PPO schedule.',
        aiAdvisorySummary: 'Advisory: Documentation complete; claimed amount within 4.3% of policy limit.',
      },
    });

    await prisma.claim.upsert({
      where: { claimNumber: 'CLM-2026-5003' },
      update: {},
      create: {
        claimNumber: 'CLM-2026-5003',
        policyId: policy1.id,
        customerId: customer1.id,
        assignedOfficerId: users['claims@insurecore.demo'].id,
        incidentDate: new Date('2026-11-05'),
        claimedPeril: 'diagnostic_care',
        description: 'Specialist diagnostic MRI and follow-up consultation.',
        claimedAmount: '2150.00',
        status: ClaimStatus.UNDER_REVIEW,
        completenessOk: true,
        idempotencyKey: 'seed-clm-5003',
        version: 2,
      },
    });

    await prisma.notification.createMany({
      data: [
        {
          userId: users['policyholder@insurecore.demo'].id,
          title: 'Claim CLM-2026-5002 Approved',
          message: 'Your health claim for $5,400.00 has been approved and queued for settlement.',
          channel: 'IN_APP',
        },
        {
          userId: users['finance@insurecore.demo'].id,
          title: 'Settlement Pending Disbursement',
          message: 'Claim CLM-2026-5002 ($5,400.00) is ready for finance payout.',
          channel: 'IN_APP',
        },
      ],
    });
  })().finally(() => {
    seedPromise = null;
  });

  return seedPromise;
}
