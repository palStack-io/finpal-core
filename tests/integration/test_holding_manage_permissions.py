"""Holdings follow the rule portfolios and accounts already have: everyone sees, the owner or an admin changes (D-47).

A holding or a link writes the balance of the account behind it, so these routes are a way into somebody's account.
"""
from decimal import Decimal
from unittest.mock import patch

import pytest

from src.extensions import db as _db
from src.models.account import Account
from src.models.investment import Investment, InvestmentTransaction, Portfolio
from tests.factories import AccountFactory, UserFactory

API = '/api/v1/investments'
FEED = 'api.v1.investments.yf_cache.get_ticker_info'


@pytest.fixture
def home(db, app, auth_headers):
    """Bob owns an account, a portfolio linked to it and a holding; Alice is a member and Ann the admin."""
    app.config['INVESTMENT_TRACKING_ENABLED'] = True
    people = {n: UserFactory(id=f'{n}@test.com', name=n, is_admin=n == 'ann', password_plain='pw') for n in ('alice', 'bob', 'ann')}
    account = AccountFactory(user_id='bob@test.com', name='Brokerage', type='investment', balance=Decimal('1000'))
    own = AccountFactory(user_id='alice@test.com', name='Alice brokerage', type='investment', balance=Decimal('50'))
    portfolio = Portfolio(name='Bob funds', user_id='bob@test.com', account_id=account.id)
    alices = Portfolio(name='Alice funds', user_id='alice@test.com')
    _db.session.add_all([portfolio, alices])
    _db.session.flush()
    holding = Investment(portfolio_id=portfolio.id, symbol='VTI', name='VTI', shares=Decimal('10'),
                         purchase_price=Decimal('90'), current_price=Decimal('100'))
    _db.session.add(holding)
    _db.session.commit()
    ids = {'account': account.id, 'own': own.id, 'portfolio': portfolio.id, 'alices': alices.id, 'holding': holding.id}
    return ids, {n: auth_headers(u, password='pw') for n, u in people.items()}


def _balance(account_id):
    _db.session.expire_all()
    return round(float(_db.session.get(Account, account_id).balance), 2)


def test_a_member_cannot_change_a_housemates_holding(client, home):
    ids, h = home
    url = f"{API}/holdings/{ids['holding']}"
    assert client.put(url, json={'shares': 1}, headers=h['alice']).status_code == 403
    assert client.delete(url, headers=h['alice']).status_code == 403
    r = client.post(f'{API}/transactions', headers=h['alice'], json={
        'investment_id': ids['holding'], 'transaction_type': 'sell', 'shares': 9, 'price': 100})
    assert r.status_code == 403
    with patch(FEED, return_value={'price': 10.0, 'name': 'X'}):
        r = client.post(f'{API}/holdings', headers=h['alice'], json={
            'portfolio_id': ids['portfolio'], 'symbol': 'X', 'shares': 1, 'purchase_price': 1})
    assert r.status_code == 403
    _db.session.expire_all()
    assert float(_db.session.get(Investment, ids['holding']).shares) == 10
    assert Investment.query.count() == 1 and InvestmentTransaction.query.count() == 0
    assert _balance(ids['account']) == 1000.0


def test_a_member_still_sees_it(client, home):
    ids, h = home
    with patch(FEED, return_value=None):
        assert client.get(f"{API}/holdings/{ids['holding']}", headers=h['alice']).status_code == 200


def test_a_member_cannot_link_a_portfolio_to_a_housemates_account(client, home):
    ids, h = home
    r = client.put(f"{API}/portfolios/{ids['alices']}", json={'account_id': ids['account']}, headers=h['alice'])
    assert r.status_code == 403
    for owner in (None, 'bob@test.com'):  # naming the account's owner as the portfolio's does not open it either
        r = client.post(f'{API}/portfolios', headers=h['alice'], json={
            'name': 'Mine', 'account_id': ids['account'], 'owner_id': owner})
        assert r.status_code == 403
    assert client.post(f'{API}/portfolios', json={'name': 'Mine', 'account_id': 99999}, headers=h['alice']).status_code == 404
    _db.session.expire_all()
    assert _db.session.get(Portfolio, ids['alices']).account_id is None
    assert Portfolio.query.count() == 2
    assert _balance(ids['account']) == 1000.0


def test_the_owner_and_the_admin_can(client, home):
    ids, h = home
    url = f"{API}/holdings/{ids['holding']}"
    assert client.put(url, json={'shares': 5}, headers=h['bob']).status_code == 200
    assert client.put(url, json={'shares': 6}, headers=h['ann']).status_code == 200
    assert client.put(f"{API}/portfolios/{ids['alices']}", json={'account_id': ids['own']}, headers=h['alice']).status_code == 200


def test_renaming_with_the_same_link_sent_back_still_works(client, home):
    ids, h = home
    r = client.put(f"{API}/portfolios/{ids['portfolio']}", json={'name': 'New', 'account_id': ids['account']}, headers=h['bob'])
    assert r.status_code == 200
    r = client.put(f"{API}/portfolios/{ids['portfolio']}", json={'account_id': None}, headers=h['bob'])
    assert r.status_code == 200
