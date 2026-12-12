"""A personal access token reads only its owner's data, on every list it can reach.

D-50 and Settings > Agent access promise it: "A token reads only your own data." `read_scope` keeps that promise (it
narrows to the caller when `g.pat` is set). Transactions and analytics used it; the accounts and budgets lists used
`visible_user_ids`, so a token read a housemate's accounts and budgets too (found in review 2026-12-11). An ordinary
session still sees the household, as decided in D-20.
"""
from datetime import datetime, timedelta
from decimal import Decimal

from src.models.account import Account
from src.models.budget import Budget
from src.models.category import Category
from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
from tests.factories import UserFactory


def _household(db):
    alice, bob = UserFactory(), UserFactory()
    for who in (alice, bob):
        db.session.add(Account(user_id=who.id, name=f'{who.id} checking', type='checking', balance=Decimal('100')))
        cat = Category(user_id=who.id, name=f'{who.id} food')
        db.session.add(cat)
        db.session.flush()
        db.session.add(Budget(user_id=who.id, category_id=cat.id, name=f'{who.id} food', amount=Decimal('50'),
                              period='monthly', active=True, start_date=datetime(2026, 1, 1)))
    db.session.commit()
    _, token = PersonalAccessToken.generate(user_id=alice.id, name='reader', scopes=SCOPE_READ,
                                            expires_at=datetime.utcnow() + timedelta(days=1))
    db.session.commit()
    return alice, bob, token


def test_a_token_lists_only_its_owners_accounts(client, db, auth_headers):
    alice, bob, token = _household(db)
    owners = {a['user_id'] for a in client.get('/api/v1/accounts/', headers={'X-API-Key': token}).get_json()['accounts']}
    assert owners == {alice.id}
    # A signed-in session still sees the household.
    session = client.get('/api/v1/accounts/', headers=auth_headers(alice)).get_json()['accounts']
    assert {a['user_id'] for a in session} == {alice.id, bob.id}


def test_a_token_lists_only_its_owners_budgets(client, db, auth_headers):
    alice, bob, token = _household(db)
    body = client.get('/api/v1/budgets/', headers={'X-API-Key': token}).get_json()
    assert {b['user_id'] for b in body['budgets']} == {alice.id}
    session = client.get('/api/v1/budgets/', headers=auth_headers(alice)).get_json()['budgets']
    assert {b['user_id'] for b in session} == {alice.id, bob.id}
