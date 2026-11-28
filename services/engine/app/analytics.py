"""Advisory-only Claims Analytics & Anomaly Detection (Assessment 06).

Strictly read-only/advisory: never issues automated underwriting or claim approvals.
"""

from decimal import Decimal, ROUND_HALF_UP
from statistics import mean, stdev
from typing import Dict, List
from pydantic import BaseModel, Field


class ClaimRecordInput(BaseModel):
    claim_id: str
    category: str
    status: str
    claimed_amount: Decimal = Field(..., ge=0)
    coverage_limit: Decimal = Field(..., gt=0)
    processing_hours: float = Field(default=0.0, ge=0.0)
    days_since_policy_start: int = Field(default=30, ge=0)


class AnalyticsSummaryResponse(BaseModel):
    advisory_only: bool = True
    total_claims: int
    total_claimed_volume: Decimal
    by_category: Dict[str, int]
    by_status: Dict[str, int]
    average_processing_hours: float


class AnomalyFlag(BaseModel):
    claim_id: str
    reason: str
    severity: str
    ratio_to_coverage: float


class AnomalyReportResponse(BaseModel):
    advisory_only: bool = True
    disclaimer: str = (
        "Advisory indicators only. Authorized Claims Officers must review and decide all claims."
    )
    flagged_count: int
    anomalies: List[AnomalyFlag]


def summarize_claims(records: List[ClaimRecordInput]) -> AnalyticsSummaryResponse:
    by_cat: Dict[str, int] = {}
    by_status: Dict[str, int] = {}
    total_vol = Decimal("0.00")
    hours: List[float] = []

    for r in records:
        cat = r.category.upper()
        st = r.status.upper()
        by_cat[cat] = by_cat.get(cat, 0) + 1
        by_status[st] = by_status.get(st, 0) + 1
        total_vol += r.claimed_amount
        hours.append(r.processing_hours)

    avg_hours = round(mean(hours), 2) if hours else 0.0
    return AnalyticsSummaryResponse(
        total_claims=len(records),
        total_claimed_volume=total_vol.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        by_category=by_cat,
        by_status=by_status,
        average_processing_hours=avg_hours,
    )


def detect_anomalies(records: List[ClaimRecordInput]) -> AnomalyReportResponse:
    anomalies: List[AnomalyFlag] = []
    amounts = [float(r.claimed_amount) for r in records]
    avg_amt = mean(amounts) if len(amounts) >= 2 else 0.0
    sd_amt = stdev(amounts) if len(amounts) >= 3 else 0.0

    for r in records:
        ratio = float(r.claimed_amount / r.coverage_limit)
        if ratio >= 0.85:
            anomalies.append(
                AnomalyFlag(
                    claim_id=r.claim_id,
                    reason="Claimed amount >= 85% of policy coverage limit",
                    severity="HIGH",
                    ratio_to_coverage=round(ratio, 4),
                )
            )
        elif r.days_since_policy_start <= 7:
            anomalies.append(
                AnomalyFlag(
                    claim_id=r.claim_id,
                    reason="Early-tenure claim filed within 7 days of policy inception",
                    severity="MEDIUM",
                    ratio_to_coverage=round(ratio, 4),
                )
            )
        elif sd_amt > 0 and float(r.claimed_amount) > avg_amt + (2.0 * sd_amt):
            anomalies.append(
                AnomalyFlag(
                    claim_id=r.claim_id,
                    reason="Statistical outlier (> 2 standard deviations above cohort mean)",
                    severity="MEDIUM",
                    ratio_to_coverage=round(ratio, 4),
                )
            )

    return AnomalyReportResponse(flagged_count=len(anomalies), anomalies=anomalies)
