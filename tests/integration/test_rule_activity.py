"""How each rule is doing this month, `GET /transaction-rules/activity` (premium revamp Wave 3, ported to core
2026-12-11).

These tests read the payload and the database: looking at how rules are doing must never change a rule's lifetime
counters (`match_count`, `last_matched`), which only `apply` raises.
"""
from datetime import date, datetime

import pytest

from src.extensions import db as _db
from src.models.transaction_rule import TransactionRule
from tests.factories import ExpenseFactory, UserFactory

URL = '/api/v1/transaction-rules/activity'


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@rules.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


def _rule(owner, name, pattern, active=True, priority=50, **extra):
    row = TransactionRule(user_id=owner.id, name=name, pattern=pattern, active=active, priority=priority, **extra)
    _db.session.add(row)
    _db.session.commit()
    return row


def _spend(owner, description, when, amount=10):
    return ExpenseFactory(user_id=owner.id, paid_by=owner.id, description=description, date=when, amount=amount)


def test_rule_activity_counts_this_months_matches_and_distinct_transactions(alex):
    from src.services.transaction_rule.activity import rule_activity
    shop = _rule(alex, 'Shop', 'whole foods')
    foods = _rule(alex, 'Foods', 'foods')                    # also matches the same two rows
    waiting = _rule(alex, 'Gym', 'gym')
    paused = _rule(alex, 'Old', 'whole', active=False)       # would match, but a paused rule does nothing
    _spend(alex, 'WHOLE FOODS 123', datetime(2026, 11, 3, 9))
    _spend(alex, 'Whole Foods Market', datetime(2026, 11, 20, 23, 30))
    _spend(alex, 'Whole Foods October', datetime(2026, 10, 31, 23, 59))   # last month: not counted
    _spend(alex, 'Gym in December', datetime(2026, 12, 1, 0, 0))           # after today: not counted

    out = rule_activity(alex, date(2026, 11, 20))

    assert out['window'] == {'key': 'month', 'start': '2026-11-01', 'end': '2026-11-20'}
    by_id = {r['id']: r for r in out['rules']}
    assert by_id[shop.id] == {'id': shop.id, 'matched': 2, 'state': 'working'}
    assert by_id[foods.id] == {'id': foods.id, 'matched': 2, 'state': 'working'}
    assert by_id[waiting.id] == {'id': waiting.id, 'matched': 0, 'state': 'waiting'}
    assert by_id[paused.id] == {'id': paused.id, 'matched': 0, 'state': 'paused'}
    # Two transactions, matched by two rules each: never 4.
    assert out['matched_transactions'] == 2
    assert out['counts'] == {'working': 2, 'waiting': 1, 'paused': 1}


def test_rule_activity_does_not_touch_tallies(client, alex, alex_h):
    rule = _rule(alex, 'Shop', 'shop', match_count=7, last_matched=datetime(2026, 1, 2, 3, 4))
    _spend(alex, 'shop', datetime.utcnow())

    resp = client.get(URL, headers=alex_h)

    assert resp.status_code == 200
    assert resp.get_json()['matched_transactions'] == 1
    _db.session.expire_all()
    row = _db.session.get(TransactionRule, rule.id)
    assert row.match_count == 7
    assert row.last_matched == datetime(2026, 1, 2, 3, 4)


def test_activity_is_only_the_callers_own(client, alex, alex_h):
    """Core has no row-level security and a core household is everyone: rules and transactions are the caller's."""
    other = UserFactory(id='sam@rules.test', name='Sam')
    theirs = _rule(other, 'Theirs', 'shop')
    _spend(other, 'shop', datetime.utcnow())
    body = client.get(URL, headers=alex_h).get_json()
    assert theirs.id not in [r['id'] for r in body['rules']]
    assert body['matched_transactions'] == 0


def test_someone_with_no_rules_gets_zeros_not_an_error(client, alex, alex_h):
    resp = client.get(URL, headers=alex_h)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body['rules'] == [] and body['matched_transactions'] == 0
    assert body['counts'] == {'working': 0, 'waiting': 0, 'paused': 0}
    assert body['window']['key'] == 'month'
