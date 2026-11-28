"""Automated pytest + HTTPX test suite for Assessments 05 and 06."""

from datetime import date
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_rules():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    rules = client.get("/api/v1/engine/rules")
    assert rules.status_code == 200
    assert "v1.0.0" in rules.json()["versions"]
    assert "v1.1.0" in rules.json()["versions"]


def test_quote_calculation_decimal_precision():
    payload = {
        "category": "HEALTH",
        "coverage_amount": "100000.00",
        "deductible": "1000.00",
        "term_months": 12,
        "applicant_age": 35,
        "risk_tier": "STANDARD",
        "prior_claims_count": 0,
        "rule_version": "v1.1.0",
    }
    res = client.post("/api/v1/engine/quote", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["eligible"] is True
    assert Decimal(data["base_premium"]) == Decimal("1925.00")
    assert Decimal(data["total_premium"]) > Decimal("1900.00")


def test_quote_invalid_category_returns_400():
    res = client.post(
        "/api/v1/engine/quote",
        json={
            "category": "SPACESHIP",
            "coverage_amount": "50000.00",
            "deductible": "500.00",
            "applicant_age": 30,
        },
    )
    assert res.status_code == 400


def test_eligibility_boundary_incident_outside_policy_dates():
    res = client.post(
        "/api/v1/engine/eligibility",
        json={
            "category": "MOTOR",
            "applicant_age": 32,
            "coverage_amount": "50000.00",
            "deductible": "500.00",
            "policy_effective_date": "2026-01-01",
            "policy_expiry_date": "2026-12-31",
            "incident_date": "2027-01-05",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["eligible"] is False
    assert data["date_valid"] is False


def test_claim_calculation_exclusion_and_deductible():
    excluded = client.post(
        "/api/v1/engine/claim-calculation",
        json={
            "category": "MOTOR",
            "coverage_limit": "50000.00",
            "deductible": "500.00",
            "claimed_amount": "4500.00",
            "prior_paid_on_policy": "0.00",
            "policy_effective_date": "2026-01-01",
            "policy_expiry_date": "2026-12-31",
            "incident_date": "2026-06-15",
            "policy_status": "ACTIVE",
            "claimed_peril": "driving_under_influence",
        },
    )
    assert excluded.status_code == 200
    assert excluded.json()["eligible"] is False
    assert Decimal(excluded.json()["eligible_claim_amount"]) == Decimal("0.00")

    valid = client.post(
        "/api/v1/engine/claim-calculation",
        json={
            "category": "MOTOR",
            "coverage_limit": "50000.00",
            "deductible": "500.00",
            "claimed_amount": "4500.00",
            "prior_paid_on_policy": "0.00",
            "policy_effective_date": "2026-01-01",
            "policy_expiry_date": "2026-12-31",
            "incident_date": "2026-06-15",
            "policy_status": "ACTIVE",
            "claimed_peril": "collision",
        },
    )
    assert valid.status_code == 200
    assert valid.json()["eligible"] is True
    assert Decimal(valid.json()["eligible_claim_amount"]) == Decimal("4000.00")


def test_analytics_advisory_only():
    records = [
        {
            "claim_id": "CLM-1",
            "category": "HEALTH",
            "status": "SUBMITTED",
            "claimed_amount": "9000.00",
            "coverage_limit": "10000.00",
            "processing_hours": 12.5,
            "days_since_policy_start": 40,
        },
        {
            "claim_id": "CLM-2",
            "category": "MOTOR",
            "status": "APPROVED",
            "claimed_amount": "1500.00",
            "coverage_limit": "50000.00",
            "processing_hours": 24.0,
            "days_since_policy_start": 3,
        },
    ]
    summary = client.post("/api/v1/analytics/claims-summary", json=records)
    assert summary.status_code == 200
    assert summary.json()["advisory_only"] is True
    assert summary.json()["total_claims"] == 2

    anomalies = client.post("/api/v1/analytics/anomalies", json=records)
    assert anomalies.status_code == 200
    assert anomalies.json()["advisory_only"] is True
    assert anomalies.json()["flagged_count"] == 2


def test_benchmark_endpoint():
    res = client.get("/api/v1/engine/benchmark?iterations=100")
    assert res.status_code == 200
    assert res.json()["iterations"] == 100
