"""A brand-new self-host has no data at all, and the Dashboard must still answer.

Hosted finPal's demo is always seeded, so its Dashboard never met an empty
household. Core is self-hosted first: the first thing a new person sees is the
Dashboard with no accounts, no transactions and no goals. Every figure it reads
must be a number or an explicit None, never a 500 and never NaN.
"""

import json
import math

import pytest

from tests.factories import UserFactory


@pytest.fixture
def user(db):
    return UserFactory(password_plain='secret')


def _no_nan(value):
    """True when nothing in the payload is NaN or infinite (JSON would carry them as invalid tokens)."""
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, dict):
        return all(_no_nan(v) for v in value.values())
    if isinstance(value, list):
        return all(_no_nan(v) for v in value)
    return True


def test_dashboard_no_goals(client, auth_headers, user):
    headers = auth_headers(user, password='secret')

    dash = client.get('/api/v1/analytics/dashboard', headers=headers)
    assert dash.status_code == 200
    data = dash.get_json()['data']
    # Nothing came in this month, so there is no rate: None, not 0% and not a division error.
    assert 'current_month_savings_rate' in data
    assert data['current_month_savings_rate'] is None
    assert data['current_month_income'] == 0
    assert _no_nan(data)

    goals = client.get('/api/v1/goals', headers=headers)
    assert goals.status_code == 200
    assert _no_nan(goals.get_json())
    # And the raw body parses as strict JSON (no NaN tokens slipped through).
    json.loads(goals.get_data(as_text=True), parse_constant=lambda c: pytest.fail(f'{c} in goals payload'))
    json.loads(dash.get_data(as_text=True), parse_constant=lambda c: pytest.fail(f'{c} in dashboard payload'))
