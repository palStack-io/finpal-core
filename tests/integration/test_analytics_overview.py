"""`GET /analytics/overview?window=30d|3m|year`: the Analytics page's figures for one named window.

Ported from finpal-premium f42f57a (tests/integration/test_wave2_server_figures.py, the three Analytics cases), plus
what core needs on top: a brand-new self-host with no rows, and the scope. Core has no row-level security, so the
scope is the query's own `scope_query(read_scope(...))`; a core household is everyone, so the case that narrows it is
a personal access token (it reads only its owner's data, D-50).
"""
from datetime import datetime, timedelta

import pytest

from src.extensions import db as _db
from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
from tests.factories import AccountFactory, CategoryFactory, ExpenseFactory, UserFactory

URL = '/api/v1/analytics/overview'


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@overview.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


def _token(user):
    _, plaintext = PersonalAccessToken.generate(
        user_id=user.id, name='mcp', scopes=SCOPE_READ, expires_at=datetime.utcnow() + timedelta(days=1))
    _db.session.commit()
    return plaintext


def test_analytics_overview_bars_add_up_to_what_went_out_and_kept_is_its_share(client, alex, alex_h):
    today = datetime.utcnow().date()
    food = CategoryFactory(user_id=alex.id, name='Groceries', spending_type='flexible')
    home = CategoryFactory(user_id=alex.id, name='Housing', spending_type='fixed')
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    at = datetime.combine(today, datetime.min.time()) + timedelta(hours=1)
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=900.0, date=at, category_id=home.id,
                   transaction_type='expense')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=100.0, date=at - timedelta(days=3),
                   category_id=food.id, transaction_type='expense')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=2000.0, date=at, transaction_type='income')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=500.0, date=at - timedelta(days=60),
                   category_id=food.id, transaction_type='expense')  # outside 30 days, inside 3 months

    body = client.get(f'{URL}?window=30d', headers=alex_h).get_json()
    assert body['window']['key'] == '30d' and body['window']['days'] == 30
    assert body['came_in'] == 2000.0 and body['went_out'] == 1000.0
    assert body['kept'] == 1000.0 and body['kept_percent'] == 50
    assert [b['name'] for b in body['where_it_went']] == ['Housing', 'Groceries']
    assert body['where_it_went'][0]['share_percent'] == 90
    assert sum(b['amount'] for b in body['where_it_went']) == body['went_out']
    assert body['in_and_out']['unit'] == 'week'
    assert round(sum(b['went_out'] for b in body['in_and_out']['buckets']), 2) == 1000.0

    three = client.get(f'{URL}?window=3m', headers=alex_h).get_json()
    assert three['went_out'] == 1500.0 and three['window']['days'] == 91
    year = client.get(f'{URL}?window=year', headers=alex_h).get_json()
    assert year['in_and_out']['unit'] == 'month'
    assert client.get(f'{URL}?window=week', headers=alex_h).status_code == 400


def test_analytics_overview_with_nothing_in_says_none_not_zero(client, alex, alex_h):
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=40.0, date=datetime.utcnow(),
                   transaction_type='expense')
    body = client.get(f'{URL}?window=30d', headers=alex_h).get_json()
    assert body['came_in'] is None and body['kept'] is None and body['kept_percent'] is None
    assert body['went_out'] == 40.0


def test_analytics_overview_names_no_category_for_unsorted_money(client, alex, alex_h):
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=70.0, category_id=None, transaction_type='expense')
    bar = client.get(f'{URL}?window=30d', headers=alex_h).get_json()['where_it_went'][0]
    assert bar['name'] is None and bar['unsorted'] is True and bar['amount'] == 70.0


@pytest.mark.parametrize('window,days,unit', [('30d', 30, 'week'), ('3m', 91, 'week'), ('year', 365, 'month')])
def test_a_brand_new_self_host_gets_zeros_and_empty_buckets_not_an_error(client, alex, alex_h, window, days, unit):
    resp = client.get(f'{URL}?window={window}', headers=alex_h)
    assert resp.status_code == 200, resp.get_json()
    body = resp.get_json()
    assert body['success'] is True
    assert body['window']['days'] == days
    assert body['came_in'] is None and body['kept'] is None and body['kept_percent'] is None
    assert body['went_out'] == 0.0 and body['where_it_went'] == []
    assert body['in_and_out']['unit'] == unit
    buckets = body['in_and_out']['buckets']
    assert buckets, 'the chart still needs its empty weeks or months'
    assert all(b['came_in'] == 0.0 and b['went_out'] == 0.0 for b in buckets)
    assert buckets[0]['start'] == body['window']['start'] and buckets[-1]['end'] == body['window']['end']


def test_the_default_window_is_30_days(client, alex, alex_h):
    assert client.get(URL, headers=alex_h).get_json()['window']['key'] == '30d'


def test_a_housemate_counts_for_a_session_but_never_for_a_personal_access_token(client, alex, alex_h):
    housemate = UserFactory(id='sam@overview.test', name='Sam')
    acct = AccountFactory(user_id=housemate.id, balance=500.0, type='checking')
    ExpenseFactory(user_id=housemate.id, account_id=acct.id, amount=250.0, date=datetime.utcnow(),
                   category_id=None, transaction_type='expense')
    ExpenseFactory(user_id=housemate.id, account_id=acct.id, amount=800.0, date=datetime.utcnow(),
                   transaction_type='income')

    session = client.get(f'{URL}?window=30d', headers=alex_h).get_json()
    assert session['went_out'] == 250.0 and session['came_in'] == 800.0

    token = client.get(f'{URL}?window=30d', headers={'X-API-Key': _token(alex)})
    assert token.status_code == 200, token.get_json()
    body = token.get_json()
    assert body['went_out'] == 0.0 and body['came_in'] is None and body['where_it_went'] == []
    assert all(b['went_out'] == 0.0 for b in body['in_and_out']['buckets'])


def test_a_member_outside_the_household_is_refused(client, alex, alex_h):
    assert client.get(f'{URL}?window=30d&member_id=nobody@else.test', headers=alex_h).status_code == 403
