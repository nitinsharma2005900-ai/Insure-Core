"""Deterministic premium, eligibility, and claim settlement calculations."""

from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional, Tuple
from pydantic import BaseModel, Field, field_validator
from app.rules import DEFAULT_RULE_VERSION, RULE_VERSIONS, ProductRule

TWO_PLACES = Decimal("0.01")
FOUR_PLACES = Decimal("0.0001")


def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class QuoteRequest(BaseModel):
    category: str = Field(..., description="HEALTH, MOTOR, LIFE, TRAVEL, HOME")
    coverage_amount: Decimal = Field(..., gt=0)
    deductible: Decimal = Field(default=Decimal("0.00"), ge=0)
    term_months: int = Field(default=12, ge=1, le=360)
    applicant_age: int = Field(..., ge=0, le=120)
    risk_tier: str = Field(default="STANDARD", description="LOW, STANDARD, ELEVATED, HIGH")
    prior_claims_count: int = Field(default=0, ge=0, le=50)
    rule_version: str = Field(default=DEFAULT_RULE_VERSION)

    @field_validator("category", "risk_tier")
    @classmethod
    def uppercase_fields(cls, v: str) -> str:
        return v.strip().upper()


class QuoteBreakdown(BaseModel):
    rule_version: str
    category: str
    eligible: bool
    eligibility_reasons: List[str]
    base_premium: Decimal
    risk_adjustment: Decimal
    deductible_discount: Decimal
    term_factor: Decimal
    subtotal_premium: Decimal
    tax_amount: Decimal
    total_premium: Decimal
    monthly_installment: Decimal
    risk_score: int
    risk_indicators: List[str]


class EligibilityRequest(BaseModel):
    category: str
    applicant_age: int = Field(..., ge=0, le=120)
    coverage_amount: Decimal = Field(..., gt=0)
    deductible: Decimal = Field(default=Decimal("0.00"), ge=0)
    policy_effective_date: date
    policy_expiry_date: date
    incident_date: Optional[date] = None
    claimed_peril: Optional[str] = None
    rule_version: str = Field(default=DEFAULT_RULE_VERSION)

    @field_validator("category")
    @classmethod
    def uppercase_cat(cls, v: str) -> str:
        return v.strip().upper()


class EligibilityResponse(BaseModel):
    eligible: bool
    rule_version: str
    reasons: List[str]
    date_valid: bool
    coverage_valid: bool
    exclusion_triggered: Optional[str] = None


class ClaimCalculationRequest(BaseModel):
    category: str
    coverage_limit: Decimal = Field(..., gt=0)
    deductible: Decimal = Field(..., ge=0)
    claimed_amount: Decimal = Field(..., gt=0)
    prior_paid_on_policy: Decimal = Field(default=Decimal("0.00"), ge=0)
    policy_effective_date: date
    policy_expiry_date: date
    incident_date: date
    policy_status: str = Field(default="ACTIVE")
    claimed_peril: Optional[str] = None
    rule_version: str = Field(default=DEFAULT_RULE_VERSION)

    @field_validator("category", "policy_status")
    @classmethod
    def upper_str(cls, v: str) -> str:
        return v.strip().upper()


class ClaimCalculationResponse(BaseModel):
    eligible: bool
    rule_version: str
    rejection_reasons: List[str]
    claimed_amount: Decimal
    remaining_coverage: Decimal
    deductible_applied: Decimal
    eligible_claim_amount: Decimal
    recommended_settlement_amount: Decimal


def get_product_rule(rule_version: str, category: str) -> Tuple[str, ProductRule]:
    if rule_version not in RULE_VERSIONS:
        raise ValueError(f"Unsupported rule_version '{rule_version}'")
    products = RULE_VERSIONS[rule_version]["products"]
    if category not in products:
        raise ValueError(f"Unsupported product category '{category}'")
    return rule_version, products[category]


def calculate_quote(req: QuoteRequest) -> QuoteBreakdown:
    version, rule = get_product_rule(req.rule_version, req.category)
    reasons: List[str] = []
    risk_indicators: List[str] = []

    if req.applicant_age < rule["min_age"] or req.applicant_age > rule["max_age"]:
        reasons.append(
            f"Applicant age {req.applicant_age} outside allowed range [{rule['min_age']}, {rule['max_age']}]"
        )
    if req.coverage_amount < rule["min_coverage"] or req.coverage_amount > rule["max_coverage"]:
        reasons.append(
            f"Coverage {req.coverage_amount} outside allowed range [{rule['min_coverage']}, {rule['max_coverage']}]"
        )
    if req.deductible < rule["min_deductible"] or req.deductible > rule["max_deductible"]:
        reasons.append(
            f"Deductible {req.deductible} outside allowed range [{rule['min_deductible']}, {rule['max_deductible']}]"
        )

    risk_multipliers = {
        "LOW": Decimal("0.88"),
        "STANDARD": Decimal("1.00"),
        "ELEVATED": Decimal("1.28"),
        "HIGH": Decimal("1.65"),
    }
    if req.risk_tier not in risk_multipliers:
        raise ValueError(f"Invalid risk_tier '{req.risk_tier}'")

    # Age & claims loading
    age_loading = Decimal("1.00")
    if req.applicant_age >= 60:
        age_loading = Decimal("1.35")
        risk_indicators.append("SENIOR_AGE_BAND")
    elif req.applicant_age <= 24 and req.category == "MOTOR":
        age_loading = Decimal("1.25")
        risk_indicators.append("YOUNG_DRIVER_BAND")

    claims_loading = Decimal("1.00") + (Decimal("0.12") * Decimal(req.prior_claims_count))
    if req.prior_claims_count >= 2:
        risk_indicators.append("MULTIPLE_PRIOR_CLAIMS")
    if req.risk_tier in ("ELEVATED", "HIGH"):
        risk_indicators.append(f"RISK_TIER_{req.risk_tier}")

    # Base annual premium = (coverage / 1000) * base_annual_rate
    base_annual = (req.coverage_amount / Decimal("1000")) * rule["base_annual_rate"]
    term_factor = (Decimal(req.term_months) / Decimal("12")).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)

    base_premium = quantize_money(base_annual * term_factor)
    combined_multiplier = risk_multipliers[req.risk_tier] * age_loading * claims_loading
    risk_adjusted = quantize_money(base_premium * combined_multiplier)
    risk_adjustment = quantize_money(risk_adjusted - base_premium)

    # Deductible discount: up to 18% of base premium depending on deductible ratio
    if rule["max_deductible"] > Decimal("0"):
        deductible_ratio = min(Decimal("1"), req.deductible / rule["max_deductible"])
        discount_pct = (deductible_ratio * Decimal("0.18")).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)
        deductible_discount = quantize_money(base_premium * discount_pct)
    else:
        deductible_discount = Decimal("0.00")

    subtotal = max(Decimal("50.00"), quantize_money(base_premium + risk_adjustment - deductible_discount))
    tax_amount = quantize_money(subtotal * rule["tax_rate"])
    total_premium = quantize_money(subtotal + tax_amount)
    monthly_installment = quantize_money(total_premium / Decimal(req.term_months))

    # Deterministic risk score 1-100
    base_score = {"LOW": 20, "STANDARD": 40, "ELEVATED": 65, "HIGH": 85}[req.risk_tier]
    risk_score = min(100, base_score + (req.prior_claims_count * 7) + (10 if req.applicant_age >= 60 else 0))

    return QuoteBreakdown(
        rule_version=version,
        category=req.category,
        eligible=len(reasons) == 0,
        eligibility_reasons=reasons,
        base_premium=base_premium,
        risk_adjustment=risk_adjustment,
        deductible_discount=deductible_discount,
        term_factor=term_factor,
        subtotal_premium=subtotal,
        tax_amount=tax_amount,
        total_premium=total_premium,
        monthly_installment=monthly_installment,
        risk_score=risk_score,
        risk_indicators=risk_indicators,
    )


def check_eligibility(req: EligibilityRequest) -> EligibilityResponse:
    version, rule = get_product_rule(req.rule_version, req.category)
    reasons: List[str] = []

    date_valid = req.policy_expiry_date > req.policy_effective_date
    if not date_valid:
        reasons.append("Policy expiry date must be after effective date")

    if req.incident_date is not None:
        if req.incident_date < req.policy_effective_date or req.incident_date > req.policy_expiry_date:
            date_valid = False
            reasons.append(
                f"Incident date {req.incident_date} is outside policy coverage window "
                f"[{req.policy_effective_date}, {req.policy_expiry_date}]"
            )

    coverage_valid = (
        rule["min_coverage"] <= req.coverage_amount <= rule["max_coverage"]
        and rule["min_deductible"] <= req.deductible <= rule["max_deductible"]
    )
    if not coverage_valid:
        reasons.append("Coverage or deductible is outside product bounds")

    if req.applicant_age < rule["min_age"] or req.applicant_age > rule["max_age"]:
        reasons.append("Applicant age outside eligible bounds")

    exclusion_triggered: Optional[str] = None
    if req.claimed_peril:
        normalized_peril = req.claimed_peril.strip().lower().replace(" ", "_")
        if normalized_peril in rule["exclusions"]:
            exclusion_triggered = normalized_peril
            reasons.append(f"Claimed peril '{normalized_peril}' is an explicit policy exclusion")

    return EligibilityResponse(
        eligible=len(reasons) == 0,
        rule_version=version,
        reasons=reasons,
        date_valid=date_valid,
        coverage_valid=coverage_valid,
        exclusion_triggered=exclusion_triggered,
    )


def calculate_claim(req: ClaimCalculationRequest) -> ClaimCalculationResponse:
    version, rule = get_product_rule(req.rule_version, req.category)
    reasons: List[str] = []

    if req.policy_status != "ACTIVE":
        reasons.append(f"Policy status is '{req.policy_status}'; must be ACTIVE on incident date")

    if req.incident_date < req.policy_effective_date or req.incident_date > req.policy_expiry_date:
        reasons.append(
            f"Incident date {req.incident_date} falls outside active policy period "
            f"{req.policy_effective_date} to {req.policy_expiry_date}"
        )

    if req.claimed_peril:
        normalized = req.claimed_peril.strip().lower().replace(" ", "_")
        if normalized in rule["exclusions"]:
            reasons.append(f"Peril '{normalized}' is excluded under rule {version}")

    remaining_coverage = max(Decimal("0.00"), quantize_money(req.coverage_limit - req.prior_paid_on_policy))
    if remaining_coverage <= Decimal("0.00"):
        reasons.append("Policy coverage limit has been exhausted")

    if reasons:
        return ClaimCalculationResponse(
            eligible=False,
            rule_version=version,
            rejection_reasons=reasons,
            claimed_amount=quantize_money(req.claimed_amount),
            remaining_coverage=remaining_coverage,
            deductible_applied=quantize_money(req.deductible),
            eligible_claim_amount=Decimal("0.00"),
            recommended_settlement_amount=Decimal("0.00"),
        )

    after_deductible = max(Decimal("0.00"), quantize_money(req.claimed_amount - req.deductible))
    if after_deductible <= Decimal("0.00"):
        reasons.append(
            f"Claimed amount ({req.claimed_amount}) does not exceed policy deductible ({req.deductible})"
        )

    eligible_amount = min(after_deductible, remaining_coverage)
    return ClaimCalculationResponse(
        eligible=len(reasons) == 0,
        rule_version=version,
        rejection_reasons=reasons,
        claimed_amount=quantize_money(req.claimed_amount),
        remaining_coverage=remaining_coverage,
        deductible_applied=quantize_money(req.deductible),
        eligible_claim_amount=eligible_amount,
        recommended_settlement_amount=eligible_amount,
    )
