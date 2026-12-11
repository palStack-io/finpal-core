"""`GET /review`: finPal's guess for an unsorted transaction, and the unsorted money counted as coming in.

The guess has a basis or it is not offered: earlier rows with the same description sorted one way (history), or one
of the person's own active rules (rule). *** READ ONLY: *** a GET never writes, so `auto_categorize_transaction`
(which raises `match_count` and commits) is never used. These tests read the payload and the database.

Ported from finpal-premium f42f57a: tests/integration/test_wave2_server_figures.py (the two Review tests); the
writes-nothing listener and the empty-user case are core's own (catch-up Task 6, 2026-12-11).
"""
from datetime import datetime, timedelta

import pytest
from sqlalchemy import event

from src.extensions import db as _db
from tests.factories import AccountFactory, CategoryFactory, ExpenseFactory, UserFactory


@pytest.fixture
def alex(db):
    return UserFactory(id='alex@wave2.test', name='Alex', password_plain='pw-alex')


@pytest.fixture
def alex_h(client, auth_headers, alex):
    return auth_headers(alex, password='pw-alex')


def _seed_guesses(alex):
    from src.models.transaction_rule import TransactionRule
    food = CategoryFactory(user_id=alex.id, name='Groceries', spending_type='flexible')
    fuel = CategoryFactory(user_id=alex.id, name='Fuel', spending_type='flexible')
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    at = datetime.utcnow()
    for days in (10, 20, 30):
        ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=50.0, date=at - timedelta(days=days),
                       description='Whole Foods Market', category_id=food.id, transaction_type='expense')
    wf = ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=127.43, date=at,
                        description='Whole Foods Market', category_id=None, transaction_type='expense')
    shell = ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=52.0, date=at,
                           description='Shell Gas Station 123', category_id=None, transaction_type='expense')
    odd = ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=9.0, date=at,
                         description='Something new', category_id=None, transaction_type='expense')
    rule = TransactionRule(user_id=alex.id, name='Shell', pattern='shell', auto_category_id=fuel.id,
                           priority=50, active=True, match_count=0)
    _db.session.add(rule)
    _db.session.commit()
    return {'food': food, 'fuel': fuel, 'wf': wf, 'shell': shell, 'odd': odd, 'rule': rule}


def test_review_guesses_from_history_and_from_a_rule_and_never_writes(client, alex, alex_h):
    s = _seed_guesses(alex)
    body = client.get('/api/v1/review/', headers=alex_h).get_json()
    rows = {r['id']: r for r in body['sections']['uncategorised']['rows']}
    assert rows[s['wf'].id]['guess'] == {'category_id': s['food'].id, 'category_name': 'Groceries', 'basis': 'history',
                                         'count': 3, 'icon_key': s['food'].icon_key, 'spending_type': 'flexible'}
    assert rows[s['shell'].id]['guess']['basis'] == 'rule'
    assert rows[s['shell'].id]['guess']['pattern'] == 'shell'
    assert rows[s['shell'].id]['guess']['category_name'] == 'Fuel'
    assert rows[s['odd'].id].get('guess') is None
    _db.session.refresh(s['rule'])
    assert s['rule'].match_count == 0, 'a GET wrote to the rule'


def test_a_guess_inherits_its_parents_spending_group(client, alex, alex_h):
    parent = CategoryFactory(user_id=alex.id, name='Food', spending_type='flexible')
    child = CategoryFactory(user_id=alex.id, name='Bakery', parent_id=parent.id, spending_type=None)
    for days in (3, 4):
        ExpenseFactory(user_id=alex.id, amount=5.0, date=datetime.utcnow() - timedelta(days=days),
                       description='Corner Bakery', category_id=child.id)
    row = ExpenseFactory(user_id=alex.id, amount=6.0, description='Corner Bakery', category_id=None)
    body = client.get('/api/v1/review/', headers=alex_h).get_json()
    guess = {r['id']: r for r in body['sections']['uncategorised']['rows']}[row.id]['guess']
    assert guess['category_name'] == 'Bakery' and guess['spending_type'] == 'flexible'


def test_review_guess_writes_nothing(client, alex, alex_h):
    """No INSERT, UPDATE or DELETE reaches the rows a guess reads, during the whole GET."""
    s = _seed_guesses(alex)
    _db.session.refresh(s['rule'])
    before = (s['rule'].match_count, s['rule'].last_matched)
    writes, seen = [], []

    def _record(conn, cursor, statement, params, context, executemany):
        seen.append(statement)
        head = statement.lstrip().split(None, 1)[0].upper()
        low = statement.lower()
        if head in ('INSERT', 'UPDATE', 'DELETE') and any(
                t in low for t in ('expenses', 'transaction_rules', 'categories', 'category_splits')):
            writes.append(statement)

    engine = _db.engine
    event.listen(engine, 'before_cursor_execute', _record)
    try:
        resp = client.get('/api/v1/review/', headers=alex_h)
    finally:
        event.remove(engine, 'before_cursor_execute', _record)
    assert resp.status_code == 200
    assert any('guess' in r for r in resp.get_json()['sections']['uncategorised']['rows'])
    assert seen, 'the listener saw no statement at all, so it proves nothing'
    assert writes == []
    _db.session.expire_all()
    from src.models.transaction_rule import TransactionRule
    rule = _db.session.get(TransactionRule, s['rule'].id)
    assert (rule.match_count, rule.last_matched) == before
    assert _db.session.get(type(s['wf']), s['wf'].id).category_id is None


def test_review_says_how_much_unsorted_money_is_counted_as_coming_in(client, alex, alex_h):
    acct = AccountFactory(user_id=alex.id, balance=1000.0, type='checking')
    for amount in (300.0, 650.0):
        ExpenseFactory(user_id=alex.id, account_id=acct.id, amount=amount, date=datetime.utcnow(),
                       description='Transfer from savings', category_id=None, transaction_type='income')
    body = client.get('/api/v1/review/', headers=alex_h).get_json()
    assert body['sections']['uncategorised']['income'] == {'count': 2, 'amount': 950.0}


def test_review_for_a_person_with_nothing_is_zeros(client, alex, alex_h):
    resp = client.get('/api/v1/review/', headers=alex_h)
    assert resp.status_code == 200
    body = resp.get_json()
    assert body['total'] == 0
    assert body['sections']['uncategorised'] == {'action': 'choose', 'rows': [], 'income': {'count': 0, 'amount': 0}}
