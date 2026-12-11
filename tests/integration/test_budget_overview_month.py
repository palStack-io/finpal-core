"""The Budgets page's month arrows (Harun 2026-11-21: "the month filter isn't working").

`GET /budgets/overview?month=YYYY-MM` answers for that calendar month: each row's spending, the group totals and the
unsorted section count that month only, and a finished month has no pace. Without `month` the payload is today's, as
before."""
from datetime import datetime
from decimal import Decimal

import pytest

from src.extensions import db as _db
from src.models.budget import Budget
from src.models.category import Category
from src.models.transaction import Expense
from tests.factories import UserFactory

ENDPOINT = '/api/v1/budgets/overview'


@pytest.fixture
def user(db):
    return UserFactory(id='month@test.com', name='Month')


def _last_month(now):
    return datetime(now.year - (now.month == 1), (now.month - 2) % 12 + 1, 10)


def _seed(user):
    groceries = Category(user_id=user.id, name='Groceries', spending_type='flexible')
    odd = Category(user_id=user.id, name='Odd things', spending_type='flexible')
    _db.session.add_all([groceries, odd])
    _db.session.commit()
    _db.session.add(Budget(user_id=user.id, category_id=groceries.id, name='Groceries', amount=Decimal('400'),
                           period='monthly', active=True, start_date=datetime(2020, 1, 1)))
    now = datetime.utcnow()
    last = _last_month(now)
    for amount, when, cat in [(120, now.replace(day=1, hour=9), groceries), (300, last, groceries), (45, last, odd)]:
        _db.session.add(Expense(description='shop', amount=Decimal(amount), date=when, card_used='card',
                                split_method='equal', paid_by=user.id, user_id=user.id, category_id=cat.id,
                                transaction_type='expense'))
    _db.session.commit()
    return now, last


def test_last_month_counts_last_months_spending_and_has_no_pace(client, auth_headers, user):
    now, last = _seed(user)
    key = last.strftime('%Y-%m')
    body = client.get(ENDPOINT, query_string={'month': key}, headers=auth_headers(user)).get_json()
    row = next(b for b in body['budgets'] if b['name'] == 'Groceries')
    assert float(row['spent']) == 300.0 and float(row['remaining']) == 100.0
    assert body['month'] == key and body['is_current_month'] is False
    assert body['pace'] is None and body['days_left'] is None and body['per_day'] is None
    assert body['totals']['actual'] == 345.0  # the unbudgeted 45 in Odd things is that month's too


def test_without_month_it_is_today_and_says_so(client, auth_headers, user):
    now, _ = _seed(user)
    body = client.get(ENDPOINT, headers=auth_headers(user)).get_json()
    row = next(b for b in body['budgets'] if b['name'] == 'Groceries')
    assert float(row['spent']) == 120.0
    assert body['month'] == now.strftime('%Y-%m') and body['is_current_month'] is True
    assert body['pace'] is not None


def test_a_future_or_malformed_month_is_a_400(client, auth_headers, user):
    now = datetime.utcnow()
    future = f'{now.year + 1}-01'
    assert client.get(ENDPOINT, query_string={'month': future}, headers=auth_headers(user)).status_code == 400
    assert client.get(ENDPOINT, query_string={'month': 'May'}, headers=auth_headers(user)).status_code == 400


def test_budgets_overview_empty_user(client, auth_headers, db):
    """A brand-new self-host with no data: 200, all three groups present, every figure zero or null, never a NaN."""
    fresh = UserFactory(id='empty@test.com', name='Empty')
    resp = client.get(ENDPOINT, headers=auth_headers(fresh))
    assert resp.status_code == 200
    body = resp.get_json()
    assert [g['spending_type'] for g in body['groups']] == ['fixed', 'flexible', 'non_monthly']
    assert all(g['planned'] == 0 and g['actual'] == 0 and g['budgets'] == [] for g in body['groups'])
    assert body['totals'] == {'planned': 0, 'actual': 0, 'budgeted_actual': 0, 'unbudgeted_actual': 0, 'remaining': 0}
    assert body['budgets'] == [] and body['budget_count'] == 0
    assert body['unsorted']['actual'] == 0 and body['unsorted']['uncategorised_actual'] == 0
    assert body['income'] is None and body['left_to_budget'] is None
    assert body['per_day'] is None and isinstance(body['days_left'], int) and body['days_left'] >= 1
    assert body['is_current_month'] is True


def test_a_past_month_with_income_answers_with_what_was_left_to_budget(client, auth_headers, user):
    """Found in review 2026-12-11: a past month's income came back as a Decimal and the planned total was a float, so
    any past month with income was a 500 (the Budgets month arrows)."""
    now, last = _seed(user)
    _db.session.add(Expense(description='Pay', amount=Decimal('1000'), date=last, card_used='card', split_method='equal',
                            paid_by=user.id, user_id=user.id, transaction_type='income'))
    _db.session.commit()
    resp = client.get(ENDPOINT, query_string={'month': last.strftime('%Y-%m')}, headers=auth_headers(user))
    assert resp.status_code == 200, resp.get_json()
    body = resp.get_json()
    assert body['income'] == 1000.0 and body['left_to_budget'] == 600.0


def test_a_split_expense_counts_once_in_its_parts(client, auth_headers, user):
    """Found in review 2026-12-11. A split expense keeps `category_id` empty and its parts are CategorySplit rows.
    The overview counted the whole amount as unsorted AND each budget counted its part, so the total ran over the
    ledger. Each part belongs to its own category, once."""
    from src.models.transaction import CategorySplit
    groceries = Category(user_id=user.id, name='Groceries', spending_type='flexible')
    home = Category(user_id=user.id, name='Home', spending_type='flexible')
    _db.session.add_all([groceries, home])
    _db.session.commit()
    _db.session.add(Budget(user_id=user.id, category_id=groceries.id, name='Groceries', amount=Decimal('400'),
                           period='monthly', active=True, start_date=datetime(2020, 1, 1)))
    now = datetime.utcnow().replace(day=1, hour=9)
    split = Expense(description='Big shop', amount=Decimal('100'), date=now, card_used='card', split_method='equal',
                    paid_by=user.id, user_id=user.id, category_id=None, has_category_splits=True,
                    transaction_type='expense')
    _db.session.add(split)
    _db.session.commit()
    _db.session.add_all([CategorySplit(expense_id=split.id, category_id=groceries.id, amount=Decimal('70')),
                         CategorySplit(expense_id=split.id, category_id=home.id, amount=Decimal('30'))])
    _db.session.commit()
    body = client.get(ENDPOINT, headers=auth_headers(user)).get_json()
    assert body['totals']['actual'] == 100.0, body['totals']
    row = next(b for b in body['budgets'] if b['name'] == 'Groceries')
    assert float(row['spent']) == 70.0
