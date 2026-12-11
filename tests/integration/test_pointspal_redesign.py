"""pointsPal redesign (2026-11-22): caps over their own period, the home view, the card page view.

Spec: finPal/docs/superpowers/specs/2026-11-22-pointspal-redesign-design.md.
"""
from datetime import datetime

import pytest

from src.extensions import db as _db
from src.modules.pointspal.models import (PointsEarnCategory, PointsProgram, PointsTransferPartner, SpendPeriodTotal,
                                          UserCard)
from tests.factories import UserFactory

NOW = datetime(2026, 11, 22, 12, 0)


@pytest.fixture
def owner(db):
    u = UserFactory(id='ppr@test.com', name='PPR', password_plain='secret', default_currency_code='USD')
    _db.session.commit()
    return u


def _program(pid, name, cats, tpg=2.0, base=1.0, fee=0.0, partners=()):
    if not PointsProgram.query.filter_by(program_id=pid).first():
        _db.session.add(PointsProgram(program_id=pid, program_name=name, issuer='Test Bank', tpg_cpp=tpg, base_cpp=base,
                                      annual_fee=fee, currency_name='Points'))
        for cat, mult, cap, period in cats:
            _db.session.add(PointsEarnCategory(program_id=pid, category=cat, multiplier=mult, cap_amount=cap,
                                               cap_period=period, multiplier_fallback=1.0))
        for name_, cpp in partners:
            _db.session.add(PointsTransferPartner(program_id=pid, partner_name=name_, ratio='1:1', type='airline',
                                                  est_cpp=cpp))
        _db.session.commit()


def _card(user_id, pid, nickname):
    c = UserCard(user_id=user_id, program_id=pid, card_nickname=nickname)
    _db.session.add(c)
    _db.session.commit()
    return c


def _spend(card, cat, period_type, key, spent, earned=0.0, missed=0.0):
    _db.session.add(SpendPeriodTotal(user_card_id=card.id, category=cat, period_type=period_type, period_key=key,
                                     total_spent=spent, total_pts_earned=earned, total_pts_missed=missed))
    _db.session.commit()


def _gold(owner):
    _program('t_gold', 'Gold', [('dining', 4.0, 25000.0, 'annual'), ('groceries', 4.0, 25000.0, 'annual'),
                                ('other', 1.0, None, None)], tpg=2.0, base=0.6, fee=325.0,
             partners=[('Air Partner', 2.2)])
    return _card(owner.id, 't_gold', 'Gold')


def test_annual_cap_reads_annual_spend(owner):
    from src.modules.pointspal.caps import cap_rows
    gold = _gold(owner)
    _spend(gold, 'dining', 'annual', '2026', 1950.0)
    _spend(gold, 'dining', 'monthly', '2026-11', 300.0)
    rows = {r['category']: r for r in cap_rows(gold, now=NOW)}
    assert rows['dining']['cap_period'] == 'annual'
    assert rows['dining']['spent'] == 1950.0 and rows['dining']['pct'] == 7.8
    assert rows['dining']['resets'] == '2027-01-01'
    assert 'other' not in rows                      # uncapped categories are not caps


def test_caps_endpoint_labels_the_cards_own_period(client, owner, auth_headers):
    gold = _gold(owner)
    _spend(gold, 'dining', 'annual', str(datetime.utcnow().year), 1950.0)
    body = client.get('/api/v1/pointspal/caps?period=monthly', headers=auth_headers(owner, password='secret')).get_json()
    dining = [r for r in body if r['category'] == 'dining'][0]
    assert dining['cap_period'] == 'annual' and dining['spent'] == 1950.0


def _setup_home(owner):
    gold = _gold(owner)
    _program('t_csr', 'Reserve', [('dining', 3.0, None, None), ('travel', 3.0, None, None)], tpg=2.0, base=1.0)
    csr = _card(owner.id, 't_csr', 'Reserve')
    year, month = str(NOW.year), f'{NOW.year}-{NOW.month:02d}'
    _spend(gold, 'dining', 'monthly', month, 500.0, earned=2000.0)
    _spend(gold, 'dining', 'annual', year, 1950.0, earned=7800.0)
    _spend(csr, 'dining', 'monthly', month, 180.0, earned=540.0, missed=180.0)
    _spend(csr, 'dining', 'annual', year, 180.0, earned=540.0)
    return gold, csr


def test_home_without_cards(owner):
    from src.modules.pointspal.home import home
    assert home(owner.id, now=NOW) == {'has_cards': False, 'value_currency': 'USD'}


def test_home_figures(owner):
    from src.modules.pointspal.home import home
    gold, csr = _setup_home(owner)
    h = home(owner.id, now=NOW)
    # Cash: gold 7,800 pts x 0.6c + csr 540 x 1.0c = 46.80 + 5.40; best: gold via its 2.2c partner, csr at 2.0c.
    assert h['hero']['value'] == 52.2 and h['hero']['partner_value'] == round(7800 * 2.2 / 100 + 540 * 2.0 / 100, 2)
    assert h['hero']['earned_month'] == 2540 and h['hero']['missed_month'] == 180
    assert h['use_points']['best_move']['card_name'] == 'Gold'
    assert h['use_now'][0]['category'] == 'dining' and h['use_now'][0]['card_name'] == 'Gold'


def test_missed_names_the_better_card(owner):
    from src.modules.pointspal.home import home
    _setup_home(owner)
    missed = home(owner.id, now=NOW)['missed']
    assert missed['card_name'] == 'Reserve' and missed['better_card_name'] == 'Gold' and missed['better_multiplier'] == 4.0
    assert missed['category'] == 'dining' and missed['points'] == 180


def test_interest_only_when_owing(owner):
    from src.models.account import Account
    from src.modules.pointspal.home import home
    _setup_home(owner)
    acct = Account(user_id=owner.id, name='Visa', type='credit', balance=-2000, apr=24, currency_code='USD')
    _db.session.add(acct)
    _db.session.commit()
    assert home(owner.id, now=NOW)['interest']['monthly_interest'] == 40.0
    acct.balance = 0
    _db.session.commit()
    assert home(owner.id, now=NOW)['interest'] is None


def test_home_values_in_reader_currency(client, db, auth_headers):
    from src.models.currency import Currency
    for code, rate, base in (('USD', 1, True), ('GBP', 1.25, False)):
        if not Currency.query.filter_by(code=code).first():
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
    _db.session.commit()
    gbp = UserFactory(password_plain='secret', default_currency_code='GBP')
    _db.session.commit()
    _setup_home(gbp)
    body = client.get('/api/v1/pointspal/home', headers=auth_headers(gbp, password='secret')).get_json()
    assert body['value_currency'] == 'GBP' and body['hero']['value'] != 52.2


def test_card_page_ranks_ways_and_caps(owner):
    from src.modules.pointspal.card_page import card_page
    gold, _ = _setup_home(owner)
    page = card_page(owner.id, gold.id, now=NOW)
    assert [w['kind'] for w in page['ways']] == ['partner', 'cash']
    assert page['ways'][0]['cpp'] == 2.2 and page['points'] == 7800
    dining = [e for e in page['earn'] if e['category'] == 'dining'][0]
    assert dining['cap']['cap_period'] == 'annual' and dining['cap']['spent'] == 1950.0
    assert page['best_for'][:2] == ['dining', 'groceries']
    assert page['linked'] is False and page['recent'] is None


def test_card_page_fee_sums_twelve_months(owner):
    from src.modules.pointspal.card_page import card_page
    gold, _ = _setup_home(owner)
    _spend(gold, 'groceries', 'monthly', '2026-03', 100.0, earned=400.0)
    _spend(gold, 'groceries', 'monthly', '2025-10', 100.0, earned=999.0)        # 13 months back: left out
    fee = card_page(owner.id, gold.id, now=NOW)['fee']
    assert fee['annual_fee_usd'] == 325.0 and fee['earned_12m'] == round((2000 + 400) * 0.6 / 100, 2)


def test_card_page_404_for_someone_elses_card(client, owner, auth_headers):
    gold, _ = _setup_home(owner)
    other = UserFactory(password_plain='secret')
    _db.session.commit()
    assert client.get(f'/api/v1/pointspal/cards/{gold.id}/page', headers=auth_headers(other, password='secret')).status_code == 404
    assert client.get(f'/api/v1/pointspal/cards/{gold.id}/page', headers=auth_headers(owner, password='secret')).status_code == 200


def test_card_page_recent_from_the_linked_account_only(owner):
    from src.models.account import Account
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.modules.pointspal.card_page import card_page
    from src.modules.pointspal.models import SimpleFinCardLink
    _, csr = _setup_home(owner)
    linked = Account(user_id=owner.id, name='Reserve acct', type='credit', external_id='sf-1', currency_code='USD')
    other = Account(user_id=owner.id, name='Checking', type='checking', currency_code='USD')
    dining = Category(name='Dining Out', user_id=owner.id)
    _db.session.add_all([linked, other, dining])
    _db.session.commit()
    _db.session.add(SimpleFinCardLink(user_id=owner.id, user_card_id=csr.id, simplefin_account_id='sf-1'))
    for acct, desc in ((linked, 'Dishoom'), (other, 'Not this card')):
        _db.session.add(Expense(user_id=owner.id, account_id=acct.id, category_id=dining.id, amount=50,
                                description=desc, date=NOW, transaction_type='expense', card_used='Card', split_method='equal',
                                paid_by=owner.id))
    _db.session.commit()
    page = card_page(owner.id, csr.id, now=NOW)
    assert page['linked'] is True and [r['description'] for r in page['recent']] == ['Dishoom']
    assert page['recent'][0]['better'] == {'card_name': 'Gold', 'multiplier': 4.0}


def test_a_dollar_cap_is_restated_in_the_readers_currency(db):
    from src.models.currency import Currency
    from src.modules.pointspal.caps import cap_rows
    from src.modules.pointspal.routes import _ReaderMoney
    for code, rate, base in (('USD', 1, True), ('GBP', 1.25, False)):
        if not Currency.query.filter_by(code=code).first():
            _db.session.add(Currency(code=code, name=code, symbol=code, rate_to_base=rate, is_base=base))
    _db.session.commit()
    gbp = UserFactory(password_plain='secret', default_currency_code='GBP')
    _db.session.commit()
    gold = _gold(gbp)
    _spend(gold, 'dining', 'annual', '2026', 1950.0)
    money = _ReaderMoney(gbp.id)
    row = [r for r in cap_rows(gold, now=NOW, money=money) if r['category'] == 'dining'][0]
    assert row['cap_amount'] == money(25000.0) and row['cap_amount'] != 25000.0
    assert row['pct'] == round(1950.0 / row['cap_amount'] * 100, 1)


def test_card_page_recent_carries_estimated_points(owner):
    """Harun 2026-11-26: "list transactions of those cards and points earned, but state it's an assumption from what the
    user entered". Each purchase carries `est_points` = amount x this card's rate for its category (the rates the person
    entered or the program's), and the page carries the total; caps and bonuses are not modelled, so the page says estimate."""
    from src.models.account import Account
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.modules.pointspal.card_page import card_page
    from src.modules.pointspal.models import SimpleFinCardLink
    _, csr = _setup_home(owner)
    linked = Account(user_id=owner.id, name='Reserve acct', type='credit', external_id='sf-2', currency_code='USD')
    dining = Category(name='Dining Out', user_id=owner.id)
    _db.session.add_all([linked, dining])
    _db.session.commit()
    _db.session.add(SimpleFinCardLink(user_id=owner.id, user_card_id=csr.id, simplefin_account_id='sf-2'))
    for amount, desc in ((50, 'Dishoom'), (12.34, 'Cafe')):
        _db.session.add(Expense(user_id=owner.id, account_id=linked.id, category_id=dining.id, amount=amount,
                                description=desc, date=NOW, transaction_type='expense', card_used='Card', split_method='equal',
                                paid_by=owner.id))
    _db.session.commit()
    page = card_page(owner.id, csr.id, now=NOW)
    rows = {r['description']: r for r in page['recent']}
    mult = rows['Dishoom']['multiplier']
    assert rows['Dishoom']['est_points'] == round(50 * mult)
    assert rows['Cafe']['est_points'] == round(12.34 * mult)
    assert page['recent_points_est'] == rows['Dishoom']['est_points'] + rows['Cafe']['est_points']


def test_card_page_unlinked_has_no_points_estimate(owner):
    from src.modules.pointspal.card_page import card_page
    _, csr = _setup_home(owner)
    assert card_page(owner.id, csr.id, now=NOW)['recent_points_est'] is None


# --- finpal-core additions (2026-12-11 catch-up) -------------------------------------------------------------------


def test_caps_restated_in_eur(client, db, auth_headers):
    """A euro reader: the program's $25,000 cap reads in euros (seeded EUR rate 1.1, so EUR 22,727.27) and the spend,
    already in euros, is measured against that, never against the dollar figure. Same on the Caps endpoint and home."""
    from src.modules.pointspal.caps import cap_rows
    from src.modules.pointspal.routes import _ReaderMoney
    eur = UserFactory(password_plain='secret', default_currency_code='EUR')
    _db.session.commit()
    gold = _gold(eur)
    year = str(datetime.utcnow().year)
    _spend(gold, 'dining', 'annual', year, 1950.0)
    money = _ReaderMoney(eur.id)
    assert money.code == 'EUR'
    expected_cap = money(25000.0)
    assert expected_cap == pytest.approx(22727.27, abs=0.01)
    row = [r for r in cap_rows(gold, money=money) if r['category'] == 'dining'][0]
    assert row['cap_amount'] == expected_cap
    assert row['pct'] == round(1950.0 / expected_cap * 100, 1) and row['pct'] != 7.8
    assert row['room_left'] == round(expected_cap - 1950.0, 2)

    headers = auth_headers(eur, password='secret')
    caps = client.get('/api/v1/pointspal/caps', headers=headers).get_json()
    dining = [r for r in caps if r['category'] == 'dining'][0]
    assert dining['cap_amount'] == expected_cap and dining['cap_period'] == 'annual'
    body = client.get('/api/v1/pointspal/home', headers=headers).get_json()
    assert body['value_currency'] == 'EUR'
    page = client.get(f'/api/v1/pointspal/cards/{gold.id}/page', headers=headers).get_json()
    earn = [e for e in page['earn'] if e['category'] == 'dining'][0]
    assert earn['cap']['cap_amount'] == expected_cap
    assert page['fee']['annual_fee_usd'] == 325.0 and page['fee']['annual_fee'] == money(325.0)


def test_home_endpoint_for_a_new_self_host_with_no_cards(client, owner, auth_headers):
    """A brand-new self-host: no cards, no programs, no spend. The home answers 200 with nothing to show, not a 500."""
    resp = client.get('/api/v1/pointspal/home', headers=auth_headers(owner, password='secret'))
    assert resp.status_code == 200
    assert resp.get_json() == {'has_cards': False, 'value_currency': 'USD'}
    assert client.get('/api/v1/pointspal/caps', headers=auth_headers(owner, password='secret')).get_json() == []
    assert client.get('/api/v1/pointspal/cards/1/page', headers=auth_headers(owner, password='secret')).status_code == 404


def test_card_page_for_a_card_with_no_spend_reads_zero(owner):
    """A card just added: every figure is zero, never missing, and there are no caps used."""
    from src.modules.pointspal.card_page import card_page
    gold = _gold(owner)
    page = card_page(owner.id, gold.id, now=NOW)
    assert page['points'] == 0 and page['cash_value'] == 0.0 and page['best_value'] == 0.0
    assert all(w['value'] == 0.0 for w in page['ways'])
    assert page['fee']['earned_12m'] == 0.0
    dining = [e for e in page['earn'] if e['category'] == 'dining'][0]
    assert dining['cap']['spent'] == 0.0 and dining['cap']['pct'] == 0.0


def test_card_page_reads_an_override_with_its_own_cap(owner):
    """The card dialog stores a manual rate with a cap as `{multiplier, cap_amount, cap_period, fallback}`, a number
    otherwise. The page must read both shapes (found in review 2026-12-11: `float()` on the dict was a 500)."""
    import json
    from src.modules.pointspal.card_page import card_page
    gold = _gold(owner)
    gold.earn_override = json.dumps({'dining': {'multiplier': 5.0, 'cap_amount': 1500, 'cap_period': 'quarterly',
                                                'fallback': 1.0},
                                     'travel': 3.0})
    _db.session.commit()
    page = card_page(owner.id, gold.id, now=NOW)
    rates = {e['category']: e['multiplier'] for e in page['earn']}
    assert rates['dining'] == 5.0 and rates['travel'] == 3.0
