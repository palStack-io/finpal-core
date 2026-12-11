"""The Budgets page's small chart: this month against last (Harun 2026-11-21). Server figures only."""
from datetime import datetime
from decimal import Decimal

import pytest

from src.extensions import db as _db
from src.models.category import Category
from src.models.transaction import Expense
from src.services.budget.compare import month_compare
from tests.factories import UserFactory

ENDPOINT = '/api/v1/budgets/compare'


@pytest.fixture
def user(db):
    return UserFactory(id='compare@test.com', name='Compare')


def _spend(user, cat, amount, when):
    _db.session.add(Expense(description='x', amount=Decimal(amount), date=when, card_used='c', split_method='equal',
                            paid_by=user.id, user_id=user.id, category_id=cat.id, transaction_type='expense'))


def _seed(user):
    housing = Category(user_id=user.id, name='Housing')
    food = Category(user_id=user.id, name='Food')
    _db.session.add_all([housing, food])
    _db.session.flush()
    power = Category(user_id=user.id, name='Electricity', parent_id=housing.id)
    _db.session.add(power)
    _db.session.flush()
    _spend(user, housing, 1800, datetime(2026, 11, 1, 9))
    _spend(user, power, 130, datetime(2026, 11, 9, 9))
    _spend(user, food, 200, datetime(2026, 11, 12, 9))
    _spend(user, food, 90, datetime(2026, 11, 25, 9))   # after "today": not counted yet
    _spend(user, housing, 1800, datetime(2026, 10, 1, 9))
    _spend(user, power, 110, datetime(2026, 10, 8, 9))
    _spend(user, food, 150, datetime(2026, 10, 10, 9))
    _spend(user, food, 300, datetime(2026, 10, 28, 9))  # last month, after day 20
    _db.session.commit()
    return housing, power, food


def test_compares_this_month_so_far_with_last_month_by_the_same_day(user):
    _seed(user)
    out = month_compare(user.id, today=datetime(2026, 11, 20, 12))
    assert out['day'] == 20 and out['is_current_month'] is True
    assert out['this'] == 2130.0           # 1800 + 130 + 200
    assert out['last_same_day'] == 2060.0  # 1800 + 110 + 150
    assert out['last_total'] == 2360.0     # + 300 on the 28th


def test_a_category_counts_its_subcategories_under_its_top_category(user):
    housing, power, food = _seed(user)
    out = month_compare(user.id, category_id=power.id, today=datetime(2026, 11, 20, 12))
    assert out['category'] == {'id': housing.id, 'name': 'Housing'}
    assert out['this'] == 1930.0 and out['last_same_day'] == 1910.0 and out['last_total'] == 1910.0


def test_a_past_month_compares_whole_months(user):
    _seed(user)
    out = month_compare(user.id, month=datetime(2026, 11, 1), today=datetime(2026, 12, 3, 12))
    assert out['is_current_month'] is False and out['day'] == 30
    assert out['this'] == 2220.0 and out['last_same_day'] == 2360.0 and out['last_total'] == 2360.0


def test_the_route_answers_and_refuses_a_category_it_cannot_read(client, auth_headers, user, db):
    _seed(user)
    ok = client.get(ENDPOINT, headers=auth_headers(user))
    assert ok.status_code == 200 and {'this', 'last_same_day', 'last_total'} <= set(ok.get_json())
    # Scope is `read_scope` (the household rule every read uses); a category outside it, or none at all, is a 404.
    assert client.get(ENDPOINT, query_string={'category_id': 987654}, headers=auth_headers(user)).status_code == 404
    assert client.get(ENDPOINT, query_string={'month': 'nope'}, headers=auth_headers(user)).status_code == 400


def test_month_series_gives_six_months_oldest_first_with_the_live_month_partial(user):
    from src.services.budget.compare import month_series
    housing, power, food = _seed(user)
    out = month_series(user.id, category_id=power.id, months=3, today=datetime(2026, 11, 20, 12))
    assert [p['month'] for p in out['months']] == ['2026-09', '2026-10', '2026-11']
    assert out['months'][-1] == {'month': '2026-11', 'total': 1930.0, 'partial': True}
    assert out['months'][1]['total'] == 1910.0 and out['months'][0]['total'] == 0.0
    assert out['average'] == 955.0  # the finished months only: (0 + 1910) / 2


def test_an_empty_user_compares_zeros(client, auth_headers, db):
    """A brand-new self-host: 200, zeros, N months of zero bars, and an average of zero over the finished months."""
    fresh = UserFactory(id='empty-compare@test.com', name='Empty')
    body = client.get(ENDPOINT, query_string={'months': 6}, headers=auth_headers(fresh)).get_json()
    assert body['success'] is True
    assert (body['this'], body['last_same_day'], body['last_total']) == (0.0, 0.0, 0.0)
    assert len(body['series']['months']) == 6 and all(p['total'] == 0.0 for p in body['series']['months'])
    assert body['series']['average'] == 0.0


def test_a_demo_account_cannot_read_a_real_household_category(client, auth_headers, user, db):
    """Core has no row-level security: the route's `read_scope` check is what keeps a real category's figures and
    name away from a demo login (whose password is published)."""
    housing, power, food = _seed(user)
    demo = UserFactory(id='demo-compare@test.com', name='Demo', is_demo_user=True)
    resp = client.get(ENDPOINT, query_string={'category_id': power.id}, headers=auth_headers(demo))
    assert resp.status_code == 404
    # and the service, asked directly, finds no root it may read (so no name and no figures leak)
    out = month_compare(demo.id, category_id=power.id, today=datetime(2026, 11, 20, 12))
    assert out['category'] is None and out['this'] == 0.0
