"""The Recurring page's server figures (premium revamp Wave 2, ported to core 2026-12-11).

Design brief rule 5: every figure on the page comes from the server's one definition, so these tests read the
PAYLOAD, never only a status code. `GET /recurring/` backs the MCP `get_recurring_transactions` tool, so the figures
are opt-in (`?summary=1`) and the default payload is pinned field by field.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest

from src.extensions import db as _db
from src.models.category import Category
from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
from src.models.recurring import RecurringExpense
from tests.factories import UserFactory

URL = '/api/v1/recurring/'


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@recurring.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


def _rule(owner, description, amount, frequency, kind='expense', active=True, start=None, category=None):
    row = RecurringExpense(user_id=owner.id, description=description, amount=amount, frequency=frequency,
                           start_date=start or datetime(2026, 1, 5), card_used='default', split_method='equal',
                           paid_by=owner.id, active=active, transaction_type=kind,
                           category_id=category.id if category else None)
    _db.session.add(row)
    _db.session.commit()
    return row


def _token(user):
    _, plaintext = PersonalAccessToken.generate(
        user_id=user.id, name='mcp', scopes=SCOPE_READ, expires_at=datetime.utcnow() + timedelta(days=1))
    _db.session.commit()
    return plaintext


# ── The one monthly table ────────────────────────────────────────────────────────────────────────────────────────

def test_every_frequency_the_api_accepts_has_a_month():
    from schemas.input_schemas import RECURRING_FREQUENCIES
    from src.services.recurring.frequency import monthly_equivalent
    assert all(monthly_equivalent(12, f) is not None for f in RECURRING_FREQUENCIES)
    assert monthly_equivalent(1200, 'biweekly') == Decimal('2600')
    assert monthly_equivalent(90, 'quarterly').quantize(Decimal('0.01')) == Decimal('30.00')
    assert monthly_equivalent(60, 'weekly') == Decimal('260')
    assert monthly_equivalent(None, 'monthly') == Decimal('0')
    assert monthly_equivalent(10, 'fortnightish') is None


def test_the_mountains_ground_reads_the_same_monthly_table(alex):
    from src.services.goal.mountains import ground_for
    _rule(alex, 'Weekly', 15, 'weekly')
    _rule(alex, 'Pay', 1200, 'biweekly')     # all six convert now: 1200 * 26 / 12 = 2600
    _, recurring, _ = ground_for(alex.id)
    assert round(float(recurring), 2) == 2665.0


def test_a_monthly_rule_from_the_31st_lands_on_the_last_day_of_a_short_month(alex):
    from src.services.recurring.frequency import lands_on
    rule = _rule(alex, 'Rent', 900, 'monthly', start=datetime(2026, 1, 31))
    assert lands_on(rule, date(2026, 4, 30))
    assert lands_on(rule, date(2026, 2, 28))
    assert not lands_on(rule, date(2026, 4, 29))
    assert lands_on(rule, date(2026, 5, 31))
    assert not lands_on(rule, date(2025, 12, 31))   # before it began


# ── The summary ──────────────────────────────────────────────────────────────────────────────────────────────────

def test_recurring_summary_is_the_monthly_equivalent_of_every_active_outgoing_row(alex):
    from src.services.recurring.summary import recurring_summary
    rules = [
        _rule(alex, 'Rent', 1200, 'monthly'),
        _rule(alex, 'Weekly shop top-up', 15, 'weekly'),       # 15 * 52 / 12 = 65.00
        _rule(alex, 'Contents insurance', 132, 'yearly'),      # 11.00
        _rule(alex, 'Old gym', 40, 'monthly', active=False),   # paused: not going out
        _rule(alex, 'Salary', 4500, 'monthly', kind='income'),
    ]
    summary, rows = recurring_summary(rules, alex, date(2026, 11, 20))

    assert summary['going_out_monthly'] == 1276.0
    assert summary['coming_in_monthly'] == 4500.0
    assert summary['share_percent'] == 28          # 1276 / 4500 = 28.4%
    assert summary['counts'] == {'out': 2, 'in': 1, 'yearly': 1}
    by_name = {r.description: rows[r.id] for r in rules}
    assert by_name['Weekly shop top-up']['monthly_amount'] == 65.0
    assert by_name['Contents insurance']['monthly_amount'] == 11.0
    assert by_name['Contents insurance']['section'] == 'yearly'
    assert by_name['Salary']['section'] == 'in'
    assert by_name['Rent']['section'] == 'out'


def test_next_date_is_the_first_day_the_rule_lands_and_none_when_paused(alex):
    from src.services.recurring.summary import recurring_summary
    rent = _rule(alex, 'Rent', 1200, 'monthly', start=datetime(2026, 1, 24))
    insurance = _rule(alex, 'Insurance', 132, 'yearly', start=datetime(2025, 3, 2))
    paused = _rule(alex, 'Paused', 10, 'monthly', active=False, start=datetime(2026, 1, 1))
    _, rows = recurring_summary([rent, insurance, paused], alex, date(2026, 11, 20))
    assert rows[rent.id]['next_date'] == '2026-11-24'
    assert rows[insurance.id]['next_date'] == '2027-03-02'
    assert rows[paused.id]['next_date'] is None


def test_no_recurring_income_means_no_share_and_an_unknown_frequency_is_named(alex):
    from src.services.recurring.summary import recurring_summary
    rules = [_rule(alex, 'Rent', 1000, 'monthly'), _rule(alex, 'Water', 90, 'fortnightish')]
    summary, rows = recurring_summary(rules, alex, date(2026, 11, 20))
    assert summary['share_percent'] is None
    assert summary['coming_in_monthly'] is None
    assert summary['going_out_monthly'] == 1000.0
    assert summary['unconvertible'] == ['Water']
    assert rows[rules[1].id]['monthly_amount'] is None


def test_a_row_takes_its_kind_from_its_category_or_its_parent(alex):
    from src.services.recurring.summary import recurring_summary
    housing = Category(name='Housing', user_id=alex.id, spending_type='fixed')
    _db.session.add(housing)
    _db.session.flush()
    rent_cat = Category(name='Rent', user_id=alex.id, parent_id=housing.id, spending_type=None)
    _db.session.add(rent_cat)
    _db.session.commit()
    rent = _rule(alex, 'Rent', 1000, 'monthly', category=rent_cat)
    loose = _rule(alex, 'Loose', 5, 'monthly')
    _, rows = recurring_summary([rent, loose], alex, date(2026, 11, 20))
    assert rows[rent.id]['spending_type'] == 'fixed'
    assert rows[loose.id]['spending_type'] is None


# ── The route ────────────────────────────────────────────────────────────────────────────────────────────────────

#: The default payload as core main (3a2fac1) returns it: the MCP tool reads exactly this.
DEFAULT_TOP_KEYS = {'success', 'recurring'}
DEFAULT_ROW_KEYS = {
    'id', 'description', 'amount', 'frequency', 'start_date', 'end_date', 'last_created', 'active', 'category_id',
    'account_id', 'transaction_type', 'destination_account_id', 'card_used', 'split_method', 'paid_by', 'user_id',
    'currency_code', 'original_amount', 'category', 'account',
}


def test_recurring_list_without_summary_is_unchanged(client, alex, alex_h):
    _rule(alex, 'Rent', 1200, 'monthly', start=datetime(2026, 1, 24))
    body = client.get(URL, headers=alex_h).get_json()
    assert set(body) == DEFAULT_TOP_KEYS
    assert body['success'] is True
    [row] = body['recurring']
    assert set(row) == DEFAULT_ROW_KEYS
    assert row['description'] == 'Rent'
    assert row['amount'] == 1200.0
    assert row['frequency'] == 'monthly'
    assert row['start_date'] == '2026-01-24T00:00:00'
    assert row['end_date'] is None
    assert row['active'] is True
    assert row['transaction_type'] == 'expense'
    assert row['paid_by'] == alex.id and row['user_id'] == alex.id
    assert row['category'] is None and row['account'] is None and row['original_amount'] is None
    # A personal access token (the MCP client) gets the same shape.
    tok = client.get(URL, headers={'X-API-Key': _token(alex)}).get_json()
    assert set(tok) == DEFAULT_TOP_KEYS and set(tok['recurring'][0]) == DEFAULT_ROW_KEYS


def test_the_list_route_adds_the_summary_only_when_asked(client, alex, alex_h):
    _rule(alex, 'Rent', 1200, 'monthly')
    _rule(alex, 'Salary', 4000, 'monthly', kind='income')
    plain = client.get(URL, headers=alex_h).get_json()
    assert 'summary' not in plain and 'monthly_amount' not in plain['recurring'][0]
    body = client.get(URL + '?summary=1', headers=alex_h).get_json()
    assert body['summary']['going_out_monthly'] == 1200.0
    assert body['summary']['share_percent'] == 30
    rent = next(r for r in body['recurring'] if r['description'] == 'Rent')
    assert rent['monthly_amount'] == 1200.0 and rent['section'] == 'out' and rent['next_date']
    assert set(rent) == DEFAULT_ROW_KEYS | {'monthly_amount', 'amount_display', 'next_date', 'section', 'spending_type'}


def test_the_summary_for_someone_with_no_recurring_rows_is_zero_not_an_error(client, alex, alex_h):
    resp = client.get(URL + '?summary=1', headers=alex_h)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body['recurring'] == []
    s = body['summary']
    assert s['going_out_monthly'] == 0.0
    assert s['coming_in_monthly'] is None and s['share_percent'] is None and s['fixed_share'] is None
    assert s['counts'] == {'out': 0, 'in': 0, 'yearly': 0} and s['unconvertible'] == []


def test_recurring_and_the_lesson_print_the_same_fixed_share(client, alex, alex_h, monkeypatch):
    """Premium walk 2026-11-21 (I2): Recurring said 35% where its own lesson said 38%. Both read ONE definition, and
    a half-way ratio rounds the same on both (the lesson used Python's half-even round)."""
    import src.services.budget.fixed_share as fs
    from src.modules.learnpal.short_figures import _fixed_share
    canon = {'fixed': fs.Decimal('1425'), 'income': fs.Decimal('3800'), 'ratio': fs.Decimal('0.375'),
             'percent': 38, 'month_start': date(2026, 10, 1)}
    monkeypatch.setattr(fs, 'fixed_share', lambda user_id, now=None: canon)
    _rule(alex, 'Rent', 1200, 'monthly')
    _rule(alex, 'Salary', 4000, 'monthly', kind='income')
    body = client.get(URL + '?summary=1', headers=alex_h).get_json()
    assert body['summary']['fixed_share']['percent'] == 38
    assert body['summary']['fixed_share']['income'] == 3800.0
    assert body['summary']['share_percent'] == 30  # the list's own measure keeps its meaning for API readers
    assert _fixed_share(alex.id)['try']['share_percent'] == '38'


def test_a_token_reads_no_housemates_category_into_a_rows_kind(client, alex, alex_h):
    """Core has no row-level security and a core household is everyone: a personal access token reads the caller
    alone (`read_scope`, D-50), so a housemate's category must not decide the kind of the caller's row."""
    sam = UserFactory(id='sam@recurring.test', name='Sam')
    theirs = Category(name='Sam housing', user_id=sam.id, spending_type='fixed')
    _db.session.add(theirs)
    _db.session.commit()
    _rule(alex, 'Shared rent', 1000, 'monthly', category=theirs)

    by_session = client.get(URL + '?summary=1', headers=alex_h).get_json()
    assert by_session['recurring'][0]['spending_type'] == 'fixed'   # the household reads it
    by_token = client.get(URL + '?summary=1', headers={'X-API-Key': _token(alex)}).get_json()
    assert by_token['recurring'][0]['spending_type'] is None
