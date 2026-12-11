"""`GET /api/v1/transactions/` for the Transactions page hero and list (Wave 1, 2026-11-20).

Three opt-in additions; a request that names none of them answers exactly as before (the phone builds in the stores
and `test_transactions_list_api.py` read all-time totals with no window):

- `window=month|30d|all` is resolved on the SERVER from the person's own date (`local_today`), so "November so far"
  is the server's November, and the payload echoes `summary.window = {key, start, end}`.
- `unsorted=1` keeps only rows nobody has sorted: no category, no split, not a transfer. `summary.unsorted_count`
  counts them in the same window and filters (minus `type` and `unsorted` itself), for the "Not sorted (N)" chip.
- `days` gives each day on the page its net total (money in minus money out, transfers excluded) over EVERY matching
  row of that day, not only the rows on this page: a day split across two pages still shows its whole total.
"""
from datetime import date, datetime, timedelta

import pytest

from src.extensions import db as _db
from src.models.transaction import CategorySplit
from tests.factories import AccountFactory, CategoryFactory, ExpenseFactory, UserFactory


@pytest.fixture
def setup(db, monkeypatch):
    today = date(2026, 11, 20)
    monkeypatch.setattr('src.services.onboarding.hard_month._today', lambda: today)
    user = UserFactory(password_plain='secret')
    account = AccountFactory(user_id=user.id)
    food = CategoryFactory(user_id=user.id)

    def add(day, amount, kind='expense', category=food, description='row'):
        return ExpenseFactory(user_id=user.id, account_id=account.id, amount=amount, date=day,
                              transaction_type=kind, category_id=category.id if category else None,
                              description=description)

    # November: in 1000 on the 2nd; out 40 + 60 on the 19th; 25 unsorted on the 19th; a transfer of 500 on the 19th
    add(datetime(2026, 11, 2, 9), 1000, 'income')
    add(datetime(2026, 11, 19, 8), 40)
    add(datetime(2026, 11, 19, 20), 60)
    add(datetime(2026, 11, 19, 12), 25, category=None, description='Unsorted shop')
    add(datetime(2026, 11, 19, 13), 500, 'transfer', category=None, description='Move to savings')
    # A split row: no category on the row itself, but sorted through its splits
    split = add(datetime(2026, 11, 18, 10), 30, category=None, description='Split shop')
    _db.session.add(CategorySplit(expense_id=split.id, category_id=food.id, amount=30))
    # October 25: inside the last 30 days, outside the month
    add(datetime(2026, 10, 25, 10), 200)
    # Long ago, unsorted
    add(datetime(2026, 1, 5, 10), 70, category=None, description='Old unsorted')
    _db.session.commit()
    return {'user': user, 'food': food}


@pytest.fixture
def headers(setup, auth_headers):
    return auth_headers(setup['user'], password='secret')


def get(client, headers, query=''):
    resp = client.get(f'/api/v1/transactions/{query}', headers=headers)
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


def test_no_window_answers_all_time_and_names_no_window(client, headers):
    body = get(client, headers)
    assert body['summary']['total_expense'] == 40 + 60 + 25 + 30 + 200 + 70
    assert body['summary']['total_income'] == 1000
    assert 'window' not in body['summary']


def test_month_window_is_the_persons_month_so_far(client, headers):
    body = get(client, headers, '?window=month')
    summary = body['summary']
    assert summary['window'] == {'key': 'month', 'start': '2026-11-01', 'end': '2026-11-20'}
    assert summary['total_income'] == 1000
    assert summary['total_expense'] == 40 + 60 + 25 + 30
    assert summary['net_balance'] == 1000 - 155
    assert all(row['date'].startswith('2026-11') for row in body['transactions'])


def test_thirty_day_window_counts_today(client, headers):
    summary = get(client, headers, '?window=30d')['summary']
    assert summary['window'] == {'key': '30d', 'start': '2026-10-22', 'end': '2026-11-20'}
    assert summary['total_expense'] == 155 + 200


def test_all_window_is_named(client, headers):
    summary = get(client, headers, '?window=all')['summary']
    assert summary['window'] == {'key': 'all', 'start': None, 'end': '2026-11-20'}
    assert summary['total_expense'] == 425


def test_unsorted_excludes_splits_and_transfers(client, headers):
    body = get(client, headers, '?window=all&unsorted=1')
    names = sorted(row['description'] for row in body['transactions'])
    assert names == ['Old unsorted', 'Unsorted shop']


def test_unsorted_count_follows_the_window_not_the_type_chip(client, headers):
    assert get(client, headers, '?window=month')['summary']['unsorted_count'] == 1
    assert get(client, headers, '?window=all')['summary']['unsorted_count'] == 2
    # The chip count stays put while another chip is selected
    assert get(client, headers, '?window=all&type=income')['summary']['unsorted_count'] == 2


def test_day_totals_cover_the_whole_day_across_pages(client, headers):
    # Page 1 of size 2 shows two rows of the 19th (newest first); the day total still counts all of the 19th's rows
    body = get(client, headers, '?window=month&per_page=2')
    days = {d['date']: d['net'] for d in body['days']}
    assert set(days) == {'2026-11-19'}
    # out 40 + 60 + 25, the transfer is not money in or out
    assert days['2026-11-19'] == -125


def test_day_totals_follow_the_filters(client, headers):
    body = get(client, headers, '?window=month&type=income')
    assert body['days'] == [{'date': '2026-11-02', 'net': 1000.0}]


def test_unknown_window_is_refused(client, headers):
    resp = client.get('/api/v1/transactions/?window=fortnight', headers=headers)
    assert resp.status_code == 400


# ── Core additions (catch-up Task 6, 2026-12-11) ─────────────────────────────────────────────────────────────────────

def test_no_window_adds_no_days_and_no_unsorted_count(client, headers):
    """The phone, the MCP server and scripts read the default payload: it must not grow."""
    body = get(client, headers)
    assert 'days' not in body
    assert 'unsorted_count' not in body['summary']
    assert set(body['summary']) == {'total_income', 'total_expense', 'net_balance'}


def test_an_empty_user_gets_zeros_not_an_error(client, db, auth_headers, monkeypatch):
    monkeypatch.setattr('src.services.onboarding.hard_month._today', lambda: date(2026, 11, 20))
    nobody = UserFactory(password_plain='secret', is_demo_user=True)  # a demo login reads only itself
    for window in ('month', '30d', 'all'):
        resp = client.get(f'/api/v1/transactions/?window={window}&unsorted=1',
                          headers=auth_headers(nobody, password='secret'))
        assert resp.status_code == 200
        body = resp.get_json()
        assert body['transactions'] == []
        assert body['days'] == []
        assert body['summary']['unsorted_count'] == 0
        assert body['summary']['total_income'] == 0
        assert body['summary']['total_expense'] == 0
        assert body['summary']['net_balance'] == 0


def _token(user):
    from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
    _, plaintext = PersonalAccessToken.generate(
        user_id=user.id, name='mcp', scopes=SCOPE_READ, expires_at=datetime.utcnow() + timedelta(days=1))
    _db.session.commit()
    return plaintext


def test_a_token_counts_only_its_own_rows_a_session_counts_the_household(client, setup, headers):
    """Core has no row-level security: the window, the unsorted count and the day totals all stay inside the list's
    own scope (`read_scope`), so a session sees the household and a personal access token only its owner."""
    housemate = UserFactory()
    ExpenseFactory(user_id=housemate.id, amount=9, date=datetime(2026, 11, 19, 15), transaction_type='expense',
                   category_id=None, description='Their unsorted')
    _db.session.commit()

    session = get(client, headers, '?window=month')
    assert session['summary']['unsorted_count'] == 2
    assert {d['date']: d['net'] for d in session['days']}['2026-11-19'] == -134

    token = client.get('/api/v1/transactions/?window=month', headers={'X-API-Key': _token(setup['user'])})
    assert token.status_code == 200
    body = token.get_json()
    assert body['summary']['unsorted_count'] == 1
    assert {d['date']: d['net'] for d in body['days']}['2026-11-19'] == -125
    assert 'Their unsorted' not in token.get_data(as_text=True)


def _currencies():
    from src.models.currency import Currency
    for code, rate, base in (('USD', 1.0, True), ('EUR', 1.08, False)):
        row = _db.session.get(Currency, code)
        if row is None:
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
        else:
            row.rate_to_base, row.is_base = rate, base
    _db.session.commit()


def test_totals_and_day_totals_convert_every_row(client, db, auth_headers):
    """Ported from finpal-premium f42f57a tests/integration/test_batch_1121_fixes.py (S1)."""
    _currencies()
    alex = UserFactory(password_plain='pw-alex', is_demo_user=True)
    when = datetime.utcnow().replace(hour=12)
    ExpenseFactory(user_id=alex.id, amount=500, currency_code='EUR', transaction_type='income', date=when)
    ExpenseFactory(user_id=alex.id, amount=1000, currency_code='USD', transaction_type='income', date=when)
    ExpenseFactory(user_id=alex.id, amount=100, currency_code='EUR', transaction_type='expense', date=when)
    _db.session.commit()

    body = client.get('/api/v1/transactions/?window=30d', headers=auth_headers(alex, password='pw-alex')).get_json()

    assert body['summary']['total_income'] == 1540.0        # 500 EUR = 540 USD, never 1,500
    assert body['summary']['total_expense'] == 108.0
    assert body['summary']['net_balance'] == 1432.0
    assert body['days'][0]['net'] == 1432.0
