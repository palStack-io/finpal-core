"""
Integration tests for pointsPal API.

Tests: wallet cards (list, create), optimizer, alerts, overview.
All require JWT auth.
"""

import pytest
from tests.factories import UserFactory


def test_wallet_cards_requires_auth(client, db):
    resp = client.get('/api/v1/wallet/cards')
    assert resp.status_code == 401


def test_wallet_cards_list_empty(client, db, auth_headers):
    user = UserFactory()
    headers = auth_headers(user)
    resp = client.get('/api/v1/wallet/cards', headers=headers)
    assert resp.status_code == 200
    data = resp.get_json()
    assert isinstance(data, list)
    assert data == []


def test_wallet_alerts_requires_auth(client, db):
    resp = client.get('/api/v1/wallet/alerts')
    assert resp.status_code == 401


def test_wallet_alerts_list_empty(client, db, auth_headers):
    user = UserFactory()
    headers = auth_headers(user)
    resp = client.get('/api/v1/wallet/alerts', headers=headers)
    assert resp.status_code == 200
    data = resp.get_json()
    assert isinstance(data, list)


def test_pointspal_overview_requires_auth(client, db):
    resp = client.get('/api/v1/pointspal/overview')
    assert resp.status_code == 401


def test_pointspal_overview_returns_200(client, db, auth_headers):
    user = UserFactory()
    headers = auth_headers(user)
    resp = client.get('/api/v1/pointspal/overview', headers=headers)
    assert resp.status_code == 200


def test_optimizer_requires_auth(client, db):
    resp = client.get('/api/v1/optimizer')
    assert resp.status_code == 401


def test_optimizer_returns_empty_for_user_with_no_cards(client, db, auth_headers):
    user = UserFactory()
    headers = auth_headers(user)
    resp = client.get('/api/v1/optimizer', headers=headers)
    assert resp.status_code == 200
    data = resp.get_json()
    assert isinstance(data, list)
    assert data == []


def test_pointspal_alerts_returns_200(client, db, auth_headers):
    user = UserFactory()
    headers = auth_headers(user)
    resp = client.get('/api/v1/pointspal/alerts', headers=headers)
    assert resp.status_code == 200


@pytest.mark.parametrize("kind,pct,next_step", [
    ("capped", 100, "Review your cards to choose where to put your next purchase."),
    ("warning_95", 95, "Review the cap before your next purchase."),
    ("warning_80", 80, "Review the cap before your next purchase."),
])
def test_persisted_alert_preserves_data_and_gives_next_step(client, db, auth_headers, kind, pct, next_step):
    from src.modules.pointspal.models import UserCard, OptimizerAlert
    user = UserFactory()
    card = UserCard(user_id=user.id, card_nickname="My everyday card")
    db.session.add(card)
    db.session.flush()
    alert = OptimizerAlert(user_id=user.id, user_card_id=card.id, category="groceries", period_type="monthly", period_key="2026-10", alert_type=kind, pct_used=pct)
    db.session.add(alert)
    db.session.commit()
    response = client.get("/api/v1/pointspal/alerts", headers=auth_headers(user))
    assert response.status_code == 200
    item = next(x for x in response.get_json() if x["id"] == alert.id)
    assert item["type"] == kind and item["dismissed"] is False
    assert "Groceries" in item["message"] and "My everyday card" in item["message"]
    assert next_step in item["message"]
    if kind != "capped":
        assert f"{pct}%" in item["message"]


def test_point_values_are_stated_in_the_readers_currency(client, db, auth_headers):
    """Point values are worked out in dollars; a pound reader gets them in pounds, never dollars with a £ (2026-11-21:
    Overview showed "Rewards you hold £5,306.80" over cards reading "$2,077.6", the same dollars)."""
    from decimal import Decimal
    from src.extensions import db as _db
    from src.models.currency import Currency
    from src.modules.pointspal.routes import _ReaderMoney
    from src.utils.currency_converter import RateTable
    for code, rate, base in (('USD', 1, True), ('GBP', 1.25, False)):
        if not Currency.query.filter_by(code=code).first():
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
    _db.session.commit()
    user = UserFactory(default_currency_code='GBP')
    money = _ReaderMoney(user.id)
    assert money.code == 'GBP'
    expected = float(round(RateTable().convert(Decimal('100'), 'USD', 'GBP'), 2))
    assert money(100) == expected and expected != 100.0

    body = client.get('/api/v1/pointspal/overview', headers=auth_headers(user)).get_json()
    assert body['value_currency'] == 'GBP' and body['total_value'] == 0.0 and 'total_value_usd' in body
    redeem = client.get('/api/v1/pointspal/redeem', headers=auth_headers(user)).get_json()
    assert redeem['value_currency'] == 'GBP' and redeem['total_value'] == 0.0

    usd = UserFactory(default_currency_code='USD')
    assert _ReaderMoney(usd.id)(12.345) == 12.35
