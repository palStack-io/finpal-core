"""The Investments page's figures (core catch-up Task 8, ported from finpal-premium f42f57a).

Every figure the page shows comes from the server's one definition (`src/services/investment/summary.py`): `totals`
and `breakdown` on `GET /investments/holdings`, and `GET /investments/performance`. Totals are restated in the
reader's currency; each row stays in its holding's own (`investments.currency_code`, NULL = the reader's own).

Ported from finpal-premium f42f57a: tests/integration/test_wave34_server_figures.py (the investment cases).
"""
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import inspect, text

from src.extensions import db as _db
from src.models.currency import Currency
from src.models.investment import Investment, Portfolio
from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
from tests.factories import UserFactory

URL = '/api/v1/investments/holdings'


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@invest.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


@pytest.fixture
def no_feed(monkeypatch):
    """The holdings list asks the price feed on every read: no network in a test."""
    import api.v1.investments as routes
    monkeypatch.setattr(routes.yf_cache, 'get_ticker_info', lambda symbol, exchange=None: None)
    monkeypatch.setattr(routes.yf_cache, 'get_ticker_history', lambda symbol, exchange=None, period=None: None)
    return routes


def _folio(user, name='Main'):
    folio = Portfolio(user_id=user.id, name=name)
    _db.session.add(folio)
    _db.session.commit()
    return folio


def _holding(portfolio, symbol, shares, paid, now):
    row = Investment(portfolio_id=portfolio.id, symbol=symbol, name=symbol, shares=shares, purchase_price=paid,
                     current_price=now)
    _db.session.add(row)
    _db.session.commit()
    return row


def _rates(*rows):
    for code, rate, base in rows:
        existing = _db.session.get(Currency, code)
        if existing:
            existing.rate_to_base, existing.is_base = rate, base
        else:
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
    _db.session.commit()


# ── The service: one set of totals ───────────────────────────────────────────────────────────────────────────────

def test_holding_totals_add_the_servers_own_row_figures(alex):
    from src.services.investment.summary import holding_totals
    folio = _folio(alex)
    rows = [_holding(folio, 'VTI', 9, 200, 268), _holding(folio, 'BND', 10, 75, 72.5)]

    assert holding_totals(rows) == {
        'worth_now': 3137.0, 'put_in': 2550.0, 'gain': 587.0, 'gain_percent': 23.02, 'count': 2,
    }


def test_a_holding_with_no_price_yet_counts_as_zero_and_never_raises(alex):
    from src.services.investment.summary import holding_totals
    row = _holding(_folio(alex), 'NEW', 2, 10, None)
    assert holding_totals([row])['worth_now'] == 0.0


def test_holding_totals_have_no_percent_when_nothing_was_put_in():
    from src.services.investment.summary import holding_totals
    assert holding_totals([])['gain_percent'] is None
    assert holding_totals([]) == {'worth_now': 0.0, 'put_in': 0.0, 'gain': 0.0, 'gain_percent': None, 'count': 0}


def test_holding_breakdown_gives_each_holding_and_each_sector_its_share_of_the_worth(alex):
    from src.services.investment.summary import holding_breakdown, holding_totals
    folio = _folio(alex)
    vti = _holding(folio, 'VTI', 9, 200, 268)          # worth 2412, put in 1800
    bnd = _holding(folio, 'BND', 10, 75, 72.5)         # worth 725, put in 750
    new = _holding(folio, 'NEW', 2, 10, None)          # no price yet: worth 0
    vti.sector, bnd.sector = 'Funds', 'Funds'
    vti.purchase_date, bnd.purchase_date = datetime(2024, 3, 1), datetime(2025, 1, 5)
    _db.session.commit()

    out = holding_breakdown([bnd, new, vti])

    assert [r['symbol'] for r in out['by_holding']] == ['VTI', 'BND', 'NEW']
    top = out['by_holding'][0]
    assert (top['worth'], top['put_in'], top['gain'], top['gain_percent'], top['share']) == (2412.0, 1800.0, 612.0, 34.0, 0.7689)
    assert out['by_holding'][1]['gain'] == -25.0
    # The rows add up to the page's totals: one definition.
    assert round(sum(r['worth'] for r in out['by_holding']), 2) == holding_totals([vti, bnd, new])['worth_now']
    assert out['by_sector'] == [{'sector': 'Funds', 'worth': 3137.0, 'share': 1.0}, {'sector': None, 'worth': 0.0, 'share': 0.0}]
    assert out['held_since'] == '2024-03-01'


def test_holding_breakdown_has_no_shares_when_nothing_is_worth_anything():
    from src.services.investment.summary import holding_breakdown
    assert holding_breakdown([]) == {'by_holding': [], 'by_sector': [], 'held_since': None, 'today': None,
                                     'a_year': None, 'notes': []}


def test_holdings_in_another_currency_are_converted_into_the_readers(alex, db):
    """A US stock is quoted in dollars: a pound reader's totals restate it in pounds (2026-11-21)."""
    from src.services.investment.summary import feed_currency, holding_breakdown, holding_totals
    _rates(('USD', 1, True), ('GBP', 1.25, False))
    folio = _folio(alex)
    us = _holding(folio, 'VTI', 10, 200, 250)     # $2,500 worth, $2,000 put in
    us.currency_code = 'USD'
    uk = _holding(folio, 'VWRL', 10, 80, 100)     # £1,000 worth, £800 put in
    uk.currency_code = 'GBP'
    _db.session.commit()

    totals = holding_totals([us, uk], 'GBP')
    assert totals['worth_now'] == 3000.0          # 2500 USD = 2000 GBP, plus 1000 GBP
    assert totals['put_in'] == 2400.0             # 2000 USD = 1600 GBP, plus 800 GBP
    rows = {r['symbol']: r for r in holding_breakdown([us, uk], 'GBP')['by_holding']}
    assert rows['VTI']['worth'] == 2000.0 and rows['VTI']['share'] == round(2000 / 3000, 4)
    assert feed_currency({'currency_code': 'USD'}) == 'USD'
    assert feed_currency({'currency_code': 'GBp'}) is None     # pence: not a currency we can convert as is
    assert feed_currency({}) is None


def test_a_holding_with_no_currency_yet_reads_as_the_readers_own(alex, db):
    from src.services.investment.summary import holding_totals
    row = _holding(_folio(alex), 'OLD', 2, 10, 15)
    assert holding_totals([row], 'GBP')['worth_now'] == 30.0


def test_todays_move_a_yearly_rate_and_the_notes_a_person_looks_for(alex):
    from src.services.investment.summary import holding_breakdown
    folio = _folio(alex)
    vti = _holding(folio, 'VTI', 10, 100, 121)     # worth 1210, put in 1000, held two years
    new = _holding(folio, 'NEW', 10, 50, 45)       # worth 450, put in 500, held a month
    vti.purchase_date, new.purchase_date = datetime(2024, 11, 21), datetime(2026, 10, 21)
    _db.session.commit()

    out = holding_breakdown([vti, new], day_moves={vti.id: 1.5, new.id: -0.5}, today=date(2026, 11, 21))

    rows = {r['symbol']: r for r in out['by_holding']}
    assert rows['VTI']['today_change'] == 15.0 and rows['NEW']['today_change'] == -5.0
    assert out['today'] == {'change': 10.0, 'percent': round(10 / 1650 * 100, 2), 'counted': 2, 'of': 2}
    assert rows['VTI']['a_year'] == 10.0          # 1000 -> 1210 over two years is 10% a year
    assert rows['NEW']['a_year'] is None          # under a year: no yearly figure
    assert out['notes'] == [
        {'kind': 'concentrated', 'symbol': 'VTI', 'share': round(1210 / 1660, 4)},
        {'kind': 'best', 'symbol': 'VTI', 'gain_percent': 21.0},
        {'kind': 'worst', 'symbol': 'NEW', 'gain_percent': -10.0},
    ]


def test_no_feed_means_no_todays_move(alex):
    from src.services.investment.summary import holding_breakdown
    row = _holding(_folio(alex), 'VTI', 1, 10, 12)
    out = holding_breakdown([row])
    assert out['today'] is None and out['by_holding'][0]['today_change'] is None


def test_performance_adds_todays_shares_times_each_days_close_carrying_a_gap_forward(alex):
    from src.services.investment.summary import performance
    folio = _folio(alex)
    a = _holding(folio, 'AAA', 2, 1, 1)
    b = _holding(folio, 'BBB', 10, 1, 1)
    c = _holding(folio, 'NOH', 5, 1, 1)
    hist = {
        'AAA': [{'date': '2026-11-01', 'close': 10}, {'date': '2026-11-02', 'close': 11}, {'date': '2026-11-03', 'close': 12}],
        'BBB': [{'date': '2026-11-02', 'close': 3}, {'date': '2026-11-04', 'close': 4}],
    }
    out = performance([a, b, c], None, '1mo', lambda s, p: hist.get(s))
    # Starts on the first day both have a price; BBB carries 3 into the 3rd, AAA carries 12 into the 4th.
    assert out['points'] == [{'date': '2026-11-02', 'worth': 52.0}, {'date': '2026-11-03', 'worth': 54.0},
                             {'date': '2026-11-04', 'worth': 64.0}]
    assert out['missing'] == ['NOH']


def test_no_falling_note_when_every_holding_is_up():
    """The smallest gain is still a gain: no 'is down' note unless a holding is below what was put in."""
    from src.services.investment.summary import _notes
    rows = [{'symbol': 'AMD', 'share': 0.3, 'gain_percent': 253.7}, {'symbol': 'NVDA', 'share': 0.2, 'gain_percent': 11.6}]
    assert [n['kind'] for n in _notes(rows)] == ['best']
    rows.append({'symbol': 'BND', 'share': 0.1, 'gain_percent': -3.3})
    assert _notes(rows)[-1] == {'kind': 'worst', 'symbol': 'BND', 'gain_percent': -3.3}


# ── The routes ───────────────────────────────────────────────────────────────────────────────────────────────────

def test_holdings_totals_restated_in_eur(client, db, auth_headers, no_feed):
    """Review Focus 3: a EUR reader with a USD holding. Rows print in the holding's own currency; the totals are in
    euros. 1 EUR = 1.10 USD here (USD is base, EUR's rate_to_base 1.10)."""
    _rates(('USD', 1, True), ('EUR', 1.10, False))
    eve = UserFactory(id='eve@invest.test', name='Eve', password_plain='pw-eve', default_currency_code='EUR')
    folio = _folio(eve)
    us = _holding(folio, 'VTI', 10, 200, 220)     # $2,200 worth, $2,000 put in
    us.currency_code = 'USD'
    eu = _holding(folio, 'VWCE', 5, 100, 110)     # EUR 550 worth, EUR 500 put in
    eu.currency_code = 'EUR'
    _db.session.commit()

    body = client.get(URL, headers=auth_headers(eve, password='pw-eve')).get_json()

    assert body['success'] is True
    rows = {r['symbol']: r for r in body['holdings']}
    assert float(rows['VTI']['current_price']) == 220.0           # the row stays in dollars
    assert body['totals'] == {'worth_now': 2550.0, 'put_in': 2318.18, 'gain': 231.82,
                              'gain_percent': 10.0, 'count': 2}   # 2000 + 550; 1818.18 + 500
    assert body['breakdown']['by_holding'][0]['symbol'] == 'VTI'
    assert body['breakdown']['by_holding'][0]['worth'] == 2000.0


def test_holdings_null_price_counts_zero(client, alex, alex_h, no_feed):
    """Review Focus 1: a holding the feed has never priced (current_price NULL) is a 200 with 0 worth, never a 500."""
    folio = _folio(alex)
    _holding(folio, 'VTI', 9, 200, 268)
    _holding(folio, 'NEW', 2, 10, None)

    res = client.get(URL, headers=alex_h)

    assert res.status_code == 200, res.get_data(as_text=True)
    totals = res.get_json()['totals']
    assert totals['worth_now'] == 2412.0 and totals['put_in'] == 1820.0 and totals['count'] == 2


def test_holdings_for_a_user_with_none_are_zeros(client, alex, alex_h, no_feed):
    body = client.get(URL, headers=alex_h).get_json()
    assert body['holdings'] == []
    assert body['totals'] == {'worth_now': 0.0, 'put_in': 0.0, 'gain': 0.0, 'gain_percent': None, 'count': 0}
    assert body['breakdown']['by_holding'] == [] and body['breakdown']['notes'] == []


def test_a_price_refresh_stores_the_feeds_currency_but_not_a_minor_unit(client, alex, alex_h, no_feed, monkeypatch):
    folio = _folio(alex)
    us = _holding(folio, 'VTI', 1, 10, 10)
    uk = _holding(folio, 'VOD', 1, 10, 10)
    feed = {'VTI': {'price': 12, 'currency_code': 'USD', 'change': 0.5},
            'VOD': {'price': 70, 'currency': 'GBp'}}
    monkeypatch.setattr(no_feed.yf_cache, 'get_ticker_info', lambda symbol, exchange=None: feed.get(symbol))

    body = client.get(URL, headers=alex_h).get_json()

    _db.session.expire_all()
    assert _db.session.get(Investment, us.id).currency_code == 'USD'
    assert _db.session.get(Investment, uk.id).currency_code is None    # pence stay NULL (= the owner's currency)
    assert body['breakdown']['today']['counted'] == 1


def test_a_feed_with_no_price_today_keeps_the_last_price(client, alex, alex_h, no_feed, monkeypatch):
    row = _holding(_folio(alex), 'VTI', 1, 10, 15)
    monkeypatch.setattr(no_feed.yf_cache, 'get_ticker_info', lambda symbol, exchange=None: {'price': None})
    client.get(URL, headers=alex_h)
    _db.session.expire_all()
    assert float(_db.session.get(Investment, row.id).current_price) == 15.0


def test_performance_route_refuses_an_unknown_period(client, alex_h, no_feed):
    assert client.get('/api/v1/investments/performance?period=5y', headers=alex_h).status_code == 400


def test_performance_for_a_user_with_no_holdings_is_empty(client, alex_h, no_feed):
    res = client.get('/api/v1/investments/performance?period=6mo', headers=alex_h)
    assert res.status_code == 200
    body = res.get_json()
    assert body['points'] == [] and body['missing'] == [] and body['currency'] == 'USD'


def test_performance_is_not_open_to_a_personal_access_token(client, db, no_feed):
    """The investments routes take a signed-in session only (`jwt_required`, like the holdings list), so a personal
    access token cannot read them at all; nothing here can widen what a token sees (D-50)."""
    owner = UserFactory(id='owner@invest.test', name='Owner')
    _holding(_folio(owner), 'AAA', 1, 1, 1)
    _, token = PersonalAccessToken.generate(user_id=owner.id, name='mcp', scopes=SCOPE_READ,
                                            expires_at=datetime.utcnow() + timedelta(days=1))
    _db.session.commit()

    res = client.get('/api/v1/investments/performance?period=1mo', headers={'Authorization': f'Bearer {token}'})

    assert res.status_code == 401 and 'points' not in (res.get_json() or {})


def test_currency_code_column_on_existing_db(app, db, client, alex, alex_h, no_feed):
    """Review Focus 2: an instance installed before holdings had a currency has no `investments.currency_code`. Boot
    adds it (`schema_reconcile`, a nullable column) without losing a row, the drift check is then clean, and the
    holdings list answers."""
    from src.utils.schema_reconcile import detect_drift, reconcile_schema
    row_id = _holding(_folio(alex), 'VTI', 3, 100, 120).id
    _db.session.remove()
    with _db.engine.begin() as connection:
        connection.execute(text('ALTER TABLE investments DROP COLUMN currency_code'))
    assert 'currency_code' not in {c['name'] for c in inspect(_db.engine).get_columns('investments')}

    applied = reconcile_schema(app, _db)
    _db.session.remove()

    assert any('investments' in s and 'currency_code' in s for s in applied), applied
    assert 'currency_code' in {c['name'] for c in inspect(_db.engine).get_columns('investments')}
    _, addable, unaddable, narrow = detect_drift(_db.engine, _db.metadata)
    assert not addable and not unaddable and not narrow
    kept = _db.session.get(Investment, row_id)
    assert kept is not None and float(kept.shares) == 3.0 and kept.currency_code is None
    res = client.get(URL, headers=alex_h)
    assert res.status_code == 200 and res.get_json()['totals']['worth_now'] == 360.0

