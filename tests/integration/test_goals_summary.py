"""The Goals hero's totals (core catch-up Task 8): saved, still to go and debt left, from the server.

Ported from finpal-premium f42f57a: tests/integration/test_goals_summary.py (plus the empty and currency cases).
"""
from datetime import date
from decimal import Decimal

from src.extensions import db as _db
from src.models.currency import Currency
from src.models.goal import Goal
from tests.factories import UserFactory


def _goal(user, **kw):
    g = Goal(user_id=user.id, name=kw.pop('name', 'A goal'), kind=kw.pop('kind', 'savings'), scope='personal',
             currency_code=kw.pop('currency_code', 'USD'), start_date=date(2026, 1, 1),
             status=kw.pop('status', 'active'), **kw)
    _db.session.add(g)
    _db.session.commit()
    return g


def test_summary_adds_saved_to_go_and_debt_left_over_active_goals(client, auth_headers, db):
    user = UserFactory(id='sum@test.com', name='Sum')
    _goal(user, name='Laptop', target_amount=Decimal('2000'), start_amount=Decimal('0'), current_manual=Decimal('650'))
    _goal(user, name='Fund', target_amount=Decimal('16000'), start_amount=Decimal('0'), current_manual=Decimal('6080'))
    _goal(user, name='Visa', kind='payoff', target_amount=Decimal('0'), start_amount=Decimal('-4000'),
          current_manual=Decimal('-2140'))
    _goal(user, name='Done', target_amount=Decimal('1200'), start_amount=Decimal('0'), current_manual=Decimal('1200'),
          status='achieved')
    plain = client.get('/api/v1/goals/', headers=auth_headers(user)).get_json()
    assert 'summary' not in plain
    body = client.get('/api/v1/goals/?summary=1', headers=auth_headers(user)).get_json()
    s = body['summary']
    assert s['saved'] == 7930.0       # 650 + 6080 + 1200: a reached goal is money saved
    assert s['to_go'] == 11270.0      # 1350 + 9920
    assert s['debt_left'] == 2140.0
    assert s['count'] == 3 and s['currency']   # goals still being climbed; the reached one adds nothing to go


def test_summary_for_a_person_with_no_goals_is_zeros(client, auth_headers, db):
    user = UserFactory(id='empty@test.com', name='Empty')
    res = client.get('/api/v1/goals/?summary=1', headers=auth_headers(user))
    assert res.status_code == 200
    body = res.get_json()
    assert body['goals'] == []
    assert body['summary'] == {'currency': 'USD', 'saved': 0.0, 'to_go': 0.0, 'debt_left': 0.0, 'count': 0}


def test_summary_is_in_the_readers_currency(client, auth_headers, db):
    for code, rate, base in (('USD', 1, True), ('EUR', 1.10, False)):
        row = _db.session.get(Currency, code)
        if row:
            row.rate_to_base, row.is_base = rate, base
        else:
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
    _db.session.commit()
    user = UserFactory(id='eur@test.com', name='Eur', default_currency_code='EUR')
    _goal(user, name='Trip', target_amount=Decimal('1100'), start_amount=Decimal('0'), current_manual=Decimal('550'))
    _goal(user, name='Fund', currency_code='EUR', target_amount=Decimal('1000'), start_amount=Decimal('0'),
          current_manual=Decimal('100'))
    s = client.get('/api/v1/goals/?summary=1', headers=auth_headers(user)).get_json()['summary']
    assert s['currency'] == 'EUR'
    assert s['saved'] == 600.0        # $550 = EUR 500, plus EUR 100
    assert s['to_go'] == 1400.0       # $550 = EUR 500, plus EUR 900
