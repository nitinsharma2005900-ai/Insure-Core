"""Explicit versioned rating, eligibility, and exclusion rules for InsureCore.

All monetary values use Python Decimal to prevent IEEE-754 floating-point drift.
"""

from decimal import Decimal
from typing import Dict, List, TypedDict


class ProductRule(TypedDict):
    category: str
    base_annual_rate: Decimal  # per 1,000 of coverage
    min_coverage: Decimal
    max_coverage: Decimal
    min_deductible: Decimal
    max_deductible: Decimal
    min_age: int
    max_age: int
    exclusions: List[str]
    tax_rate: Decimal


RULE_VERSIONS: Dict[str, Dict[str, object]] = {
    "v1.0.0": {
        "effective_from": "2025-01-01",
        "description": "Initial InsureCore actuarial rating & eligibility ruleset",
        "products": {
            "HEALTH": ProductRule(
                category="HEALTH",
                base_annual_rate=Decimal("18.50"),
                min_coverage=Decimal("10000.00"),
                max_coverage=Decimal("1000000.00"),
                min_deductible=Decimal("250.00"),
                max_deductible=Decimal("10000.00"),
                min_age=18,
                max_age=75,
                exclusions=[
                    "cosmetic_surgery",
                    "experimental_treatment",
                    "pre_existing_waiting_period",
                    "self_inflicted_injury",
                ],
                tax_rate=Decimal("0.05"),
            ),
            "MOTOR": ProductRule(
                category="MOTOR",
                base_annual_rate=Decimal("24.00"),
                min_coverage=Decimal("5000.00"),
                max_coverage=Decimal("250000.00"),
                min_deductible=Decimal("250.00"),
                max_deductible=Decimal("5000.00"),
                min_age=18,
                max_age=80,
                exclusions=[
                    "driving_under_influence",
                    "unlicensed_driver",
                    "commercial_racing",
                    "wear_and_tear",
                ],
                tax_rate=Decimal("0.08"),
            ),
            "LIFE": ProductRule(
                category="LIFE",
                base_annual_rate=Decimal("9.20"),
                min_coverage=Decimal("25000.00"),
                max_coverage=Decimal("5000000.00"),
                min_deductible=Decimal("0.00"),
                max_deductible=Decimal("0.00"),
                min_age=18,
                max_age=70,
                exclusions=[
                    "fraudulent_disclosure",
                    "suicide_within_two_years",
                    "war_and_terrorism",
                ],
                tax_rate=Decimal("0.02"),
            ),
            "TRAVEL": ProductRule(
                category="TRAVEL",
                base_annual_rate=Decimal("12.00"),
                min_coverage=Decimal("2000.00"),
                max_coverage=Decimal("250000.00"),
                min_deductible=Decimal("100.00"),
                max_deductible=Decimal("2500.00"),
                min_age=1,
                max_age=85,
                exclusions=[
                    "travel_against_medical_advice",
                    "extreme_adventure_sports",
                    "unattended_baggage",
                ],
                tax_rate=Decimal("0.05"),
            ),
            "HOME": ProductRule(
                category="HOME",
                base_annual_rate=Decimal("7.80"),
                min_coverage=Decimal("25000.00"),
                max_coverage=Decimal("3000000.00"),
                min_deductible=Decimal("500.00"),
                max_deductible=Decimal("25000.00"),
                min_age=18,
                max_age=95,
                exclusions=[
                    "intentional_damage",
                    "gradual_deterioration",
                    "nuclear_hazard",
                    "unoccupied_over_60_days",
                ],
                tax_rate=Decimal("0.06"),
            ),
        },
    },
    "v1.1.0": {
        "effective_from": "2026-01-01",
        "description": "2026 calibrated rating ruleset with updated health & motor risk bands",
        "products": {
            "HEALTH": ProductRule(
                category="HEALTH",
                base_annual_rate=Decimal("19.25"),
                min_coverage=Decimal("10000.00"),
                max_coverage=Decimal("1500000.00"),
                min_deductible=Decimal("250.00"),
                max_deductible=Decimal("15000.00"),
                min_age=18,
                max_age=80,
                exclusions=[
                    "cosmetic_surgery",
                    "experimental_treatment",
                    "pre_existing_waiting_period",
                    "self_inflicted_injury",
                ],
                tax_rate=Decimal("0.05"),
            ),
            "MOTOR": ProductRule(
                category="MOTOR",
                base_annual_rate=Decimal("25.50"),
                min_coverage=Decimal("5000.00"),
                max_coverage=Decimal("300000.00"),
                min_deductible=Decimal("250.00"),
                max_deductible=Decimal("5000.00"),
                min_age=18,
                max_age=80,
                exclusions=[
                    "driving_under_influence",
                    "unlicensed_driver",
                    "commercial_racing",
                    "wear_and_tear",
                ],
                tax_rate=Decimal("0.08"),
            ),
            "LIFE": ProductRule(
                category="LIFE",
                base_annual_rate=Decimal("9.00"),
                min_coverage=Decimal("25000.00"),
                max_coverage=Decimal("5000000.00"),
                min_deductible=Decimal("0.00"),
                max_deductible=Decimal("0.00"),
                min_age=18,
                max_age=70,
                exclusions=[
                    "fraudulent_disclosure",
                    "suicide_within_two_years",
                    "war_and_terrorism",
                ],
                tax_rate=Decimal("0.02"),
            ),
            "TRAVEL": ProductRule(
                category="TRAVEL",
                base_annual_rate=Decimal("12.50"),
                min_coverage=Decimal("2000.00"),
                max_coverage=Decimal("300000.00"),
                min_deductible=Decimal("100.00"),
                max_deductible=Decimal("2500.00"),
                min_age=1,
                max_age=85,
                exclusions=[
                    "travel_against_medical_advice",
                    "extreme_adventure_sports",
                    "unattended_baggage",
                ],
                tax_rate=Decimal("0.05"),
            ),
            "HOME": ProductRule(
                category="HOME",
                base_annual_rate=Decimal("8.10"),
                min_coverage=Decimal("25000.00"),
                max_coverage=Decimal("3500000.00"),
                min_deductible=Decimal("500.00"),
                max_deductible=Decimal("25000.00"),
                min_age=18,
                max_age=95,
                exclusions=[
                    "intentional_damage",
                    "gradual_deterioration",
                    "nuclear_hazard",
                    "unoccupied_over_60_days",
                ],
                tax_rate=Decimal("0.06"),
            ),
        },
    },
}

DEFAULT_RULE_VERSION = "v1.1.0"
