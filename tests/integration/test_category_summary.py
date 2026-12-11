"""The Categories page's server figures, `GET /categories/summary` (premium revamp Wave 2, ported to core 2026-12-11).

Design brief rule 5: every figure comes from the server's one definition; these tests read the payload.
"""
from datetime import datetime, timedelta

import pytest

from tests.factories import AccountFactory, CategoryFactory, ExpenseFactory, UserFactory

URL = '/api/v1/categories/summary'


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@categories.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


def test_category_summary_splits_this_month_by_kind_with_the_inherited_kind(client, alex, alex_h):
    today = datetime.utcnow().date()
    housing = CategoryFactory(user_id=alex.id, name='Housing', spending_type='fixed')
    rent = CategoryFactory(user_id=alex.id, name='Rent', parent_id=housing.id, spending_type=None)
    food = CategoryFactory(user_id=alex.id, name='Groceries', spending_type='flexible')
    loose = CategoryFactory(user_id=alex.id, name='Odd things', spending_type=None)
    pay = CategoryFactory(user_id=alex.id, name='Salary', spending_type=None, kind='income')
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    when = datetime.combine(today.replace(day=1), datetime.min.time()) + timedelta(hours=9)
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=600.0, date=when, category_id=rent.id,
                   transaction_type='expense')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=400.0, date=when, category_id=food.id,
                   transaction_type='expense')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=2000.0, date=when, category_id=pay.id,
                   transaction_type='income')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=50.0, date=when - timedelta(days=40),
                   category_id=food.id, transaction_type='expense')  # last month: not counted

    body = client.get(URL, headers=alex_h).get_json()
    assert body['window']['start'] == today.replace(day=1).isoformat()
    assert body['came_in'] == 2000.0
    assert body['groups']['fixed'] == {'amount': 600.0, 'share_of_income': 30, 'share_of_spending': 60}
    assert body['groups']['flexible']['amount'] == 400.0
    assert body['groups']['non_monthly']['amount'] == 0.0
    rows = {r['id']: r for r in body['categories']}
    assert rows[rent.id] == {'id': rent.id, 'amount': 600.0, 'kind': 'fixed', 'inherited': True}
    assert rows[loose.id]['kind'] is None
    assert pay.id not in rows
    assert body['not_sorted']['count'] == 1


def test_two_housemates_groceries_stay_two_rows(client, alex, alex_h):
    """Keyed by category id, not merged by name as the Analytics bars are."""
    sam = UserFactory(id='sam@categories.test', name='Sam')
    mine = CategoryFactory(user_id=alex.id, name='Groceries', spending_type='flexible')
    theirs = CategoryFactory(user_id=sam.id, name='Groceries', spending_type='flexible')
    a = AccountFactory(user_id=alex.id, balance=0.0, type='checking')
    b = AccountFactory(user_id=sam.id, balance=0.0, type='checking')
    at = datetime.combine(datetime.utcnow().date().replace(day=1), datetime.min.time()) + timedelta(hours=8)
    ExpenseFactory(user_id=alex.id, account_id=a.id, amount=30.0, date=at, category_id=mine.id)
    ExpenseFactory(user_id=sam.id, account_id=b.id, amount=70.0, date=at, category_id=theirs.id)

    rows = {r['id']: r for r in client.get(URL, headers=alex_h).get_json()['categories']}
    assert rows[mine.id]['amount'] == 30.0
    assert rows[theirs.id]['amount'] == 70.0


def test_the_analytics_bars_still_merge_by_name(client, alex):
    from src.services.analytics.service import AnalyticsService
    sam = UserFactory(id='sam2@categories.test', name='Sam')
    mine = CategoryFactory(user_id=alex.id, name='Groceries')
    theirs = CategoryFactory(user_id=sam.id, name='Groceries')
    at = datetime.utcnow()
    rows = [ExpenseFactory(user_id=alex.id, amount=30.0, date=at, category_id=mine.id),
            ExpenseFactory(user_id=sam.id, amount=70.0, date=at, category_id=theirs.id)]
    [bar] = AnalyticsService()._get_category_spending(rows, {}, start=at - timedelta(days=1), end=at + timedelta(days=1),
                                                     limit=None, display_code='USD')
    assert bar['name'] == 'Groceries' and bar['amount'] == 100.0 and sorted(bar['ids']) == sorted([mine.id, theirs.id])


def test_someone_with_no_categories_and_no_money_gets_zeros_not_an_error(client, alex, alex_h):
    resp = client.get(URL, headers=alex_h)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body['came_in'] is None
    assert body['categories'] == []
    assert body['not_sorted'] == {'amount': 0.0, 'count': 0}
    for kind in ('fixed', 'flexible', 'non_monthly'):
        assert body['groups'][kind] == {'amount': 0.0, 'share_of_income': None, 'share_of_spending': None}
