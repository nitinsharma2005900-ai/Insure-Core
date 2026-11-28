"""FastAPI entrypoint for InsureCore Premium, Eligibility & Analytics Engine."""

import logging
import time
import uuid
from decimal import Decimal
from typing import List
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.analytics import (
    AnalyticsSummaryResponse,
    AnomalyReportResponse,
    ClaimRecordInput,
    detect_anomalies,
    summarize_claims,
)
from app.calculator import (
    ClaimCalculationRequest,
    ClaimCalculationResponse,
    EligibilityRequest,
    EligibilityResponse,
    QuoteBreakdown,
    QuoteRequest,
    calculate_claim,
    calculate_quote,
    check_eligibility,
)
from app.rules import DEFAULT_RULE_VERSION, RULE_VERSIONS

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("insurecore.engine")

app = FastAPI(
    title="InsureCore Python Actuarial & Analytics Engine",
    version="1.1.0",
    description=(
        "Deterministic Decimal-based premium calculation, eligibility verification, "
        "and advisory-only claims analytics service."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-Id", str(uuid.uuid4()))
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["X-Request-Id"] = request_id
    response.headers["X-Response-Time-Ms"] = str(duration_ms)
    logger.info(
        '{"request_id": "%s", "method": "%s", "path": "%s", "status": %d, "duration_ms": %.2f}',
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


@app.get("/health")
def health():
    return {"status": "ok", "service": "insurecore-engine", "default_rule_version": DEFAULT_RULE_VERSION}


@app.get("/ready")
def ready():
    return {"status": "ready", "rule_versions": list(RULE_VERSIONS.keys())}


@app.get("/api/v1/engine/rules")
def list_rules():
    return {
        "default_rule_version": DEFAULT_RULE_VERSION,
        "versions": {
            ver: {
                "effective_from": data["effective_from"],
                "description": data["description"],
                "categories": list(data["products"].keys()),
            }
            for ver, data in RULE_VERSIONS.items()
        },
    }


@app.post("/api/v1/engine/quote", response_model=QuoteBreakdown)
def compute_quote(payload: QuoteRequest):
    try:
        return calculate_quote(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/engine/eligibility", response_model=EligibilityResponse)
def verify_eligibility(payload: EligibilityRequest):
    try:
        return check_eligibility(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/engine/claim-calculation", response_model=ClaimCalculationResponse)
def compute_claim_settlement(payload: ClaimCalculationRequest):
    try:
        return calculate_claim(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/v1/engine/benchmark")
def run_benchmark(iterations: int = 500):
    if iterations < 1 or iterations > 5000:
        raise HTTPException(status_code=400, detail="iterations must be between 1 and 5000")
    sample = QuoteRequest(
        category="HEALTH",
        coverage_amount=Decimal("100000.00"),
        deductible=Decimal("1000.00"),
        term_months=12,
        applicant_age=34,
        risk_tier="STANDARD",
        prior_claims_count=0,
    )
    t0 = time.perf_counter()
    last_result = None
    for _ in range(iterations):
        last_result = calculate_quote(sample)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 3)
    return {
        "iterations": iterations,
        "elapsed_ms": elapsed_ms,
        "ops_per_second": round((iterations / (elapsed_ms / 1000)) if elapsed_ms > 0 else 0, 1),
        "sample_total_premium": str(last_result.total_premium) if last_result else "0.00",
    }


@app.post("/api/v1/analytics/claims-summary", response_model=AnalyticsSummaryResponse)
def analytics_claims_summary(records: List[ClaimRecordInput]):
    return summarize_claims(records)


@app.post("/api/v1/analytics/anomalies", response_model=AnomalyReportResponse)
def analytics_anomalies(records: List[ClaimRecordInput]):
    return detect_anomalies(records)


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(status_code=500, content={"detail": "Internal engine error"})
