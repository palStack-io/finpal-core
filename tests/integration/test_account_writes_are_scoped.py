"""An account id from the client is checked against what the caller may use, on create and on edit.

`destination_account_id` was already checked; `account_id` was a raw foreign key, and the balance arithmetic moves
the named account's balance. A demo password is published and `visible_user_ids` narrows a demo caller to itself,
so without the check a demo caller could book a transaction on, and so change the balance of, a real member's
account (found in review 2026-12-11). A housemate may still book on another member's account, as before.
"""
from datetime import datetime
from decimal import Decimal

from src.models.account import Account
from src.models.transaction import Expense
from tests.factories import UserFactory

REFUSED = 'Unknown account, or it is not yours.'


def _account(db, owner, name):
    acct = Account(user_id=owner.id, name=name, type='checking', balance=Decimal('1000'))
    db.session.add(acct)
    db.session.commit()
    return acct


def test_a_demo_caller_cannot_book_on_a_members_account(client, db, auth_headers):
    member, demo = UserFactory(), UserFactory(is_demo_user=True)
    theirs = _account(db, member, 'Member checking')
    resp = client.post('/api/v1/transactions/', headers=auth_headers(demo), json={
        'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'account_id': theirs.id})
    assert resp.status_code == 400 and REFUSED in resp.get_data(as_text=True), resp.get_data(as_text=True)[:300]
    assert Expense.query.filter_by(user_id=demo.id).count() == 0
    assert db.session.get(Account, theirs.id).balance == Decimal('1000')


def test_a_demo_caller_cannot_move_its_row_onto_a_members_account(client, db, auth_headers):
    member, demo = UserFactory(), UserFactory(is_demo_user=True)
    theirs = _account(db, member, 'Member checking')
    mine = _account(db, demo, 'Demo checking')
    exp = Expense(user_id=demo.id, description='Paint', amount=25, date=datetime(2026, 3, 3), account_id=mine.id,
                  transaction_type='expense', split_method='equal', paid_by=demo.id, split_with='', card_used='Cash')
    db.session.add(exp)
    db.session.commit()
    resp = client.put(f'/api/v1/transactions/{exp.id}', headers=auth_headers(demo), json={'account_id': theirs.id})
    assert resp.status_code == 400 and REFUSED in resp.get_data(as_text=True), resp.get_data(as_text=True)[:300]
    assert db.session.get(Expense, exp.id).account_id == mine.id
    assert db.session.get(Account, theirs.id).balance == Decimal('1000')


def test_bad_account_ids_are_refused_and_none_means_no_account(client, db, auth_headers):
    demo = UserFactory(is_demo_user=True)
    mine = _account(db, demo, 'Demo checking')
    for bad in (mine.id + 0.5, True, 'x', [mine.id], 999999):
        resp = client.post('/api/v1/transactions/', headers=auth_headers(demo), json={
            'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'account_id': bad})
        assert resp.status_code == 400, (bad, resp.status_code)
    for ok in (None, mine.id):
        resp = client.post('/api/v1/transactions/', headers=auth_headers(demo), json={
            'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'account_id': ok})
        assert resp.status_code == 201, (ok, resp.get_data(as_text=True)[:300])


def test_a_housemate_may_still_book_on_another_members_account(client, db, auth_headers):
    member, housemate = UserFactory(), UserFactory()
    theirs = _account(db, member, 'Member card')
    resp = client.post('/api/v1/transactions/', headers=auth_headers(housemate), json={
        'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'account_id': theirs.id})
    assert resp.status_code == 201, resp.get_data(as_text=True)[:300]
    assert Expense.query.filter_by(user_id=housemate.id).one().account_id == theirs.id


def test_a_recurring_bill_cannot_name_a_members_account_or_change_hands(client, db, auth_headers):
    from src.models.recurring import RecurringExpense
    member, demo = UserFactory(), UserFactory(is_demo_user=True)
    theirs = _account(db, member, 'Member checking')
    resp = client.post('/api/v1/recurring/', headers=auth_headers(demo), json={
        'description': 'Gym', 'amount': 30, 'frequency': 'monthly', 'account_id': theirs.id})
    assert resp.status_code == 400 and REFUSED in resp.get_data(as_text=True), resp.get_data(as_text=True)[:300]

    bill = RecurringExpense(user_id=demo.id, description='Gym', amount=30, frequency='monthly',
                            start_date=datetime(2026, 1, 1), paid_by=demo.id, card_used='Cash', split_method='equal')
    db.session.add(bill)
    db.session.commit()
    resp = client.put(f'/api/v1/recurring/{bill.id}', headers=auth_headers(demo), json={'account_id': theirs.id})
    assert resp.status_code == 400, resp.get_data(as_text=True)[:300]
    # `user_id` is not editable: the bill stays the demo caller's, and the rest of the edit still applies.
    resp = client.put(f'/api/v1/recurring/{bill.id}', headers=auth_headers(demo),
                      json={'user_id': member.id, 'description': 'Gym, renamed'})
    assert resp.status_code == 200, resp.get_data(as_text=True)[:300]
    row = db.session.get(RecurringExpense, bill.id)
    assert row.user_id == demo.id and row.description == 'Gym, renamed'


def test_a_rule_cannot_file_rows_onto_a_members_account(client, db, auth_headers):
    from src.models.transaction_rule import TransactionRule
    member, demo = UserFactory(), UserFactory(is_demo_user=True)
    theirs = _account(db, member, 'Member checking')
    resp = client.post('/api/v1/transaction-rules/', headers=auth_headers(demo), json={
        'name': 'Paint', 'pattern': 'paint', 'auto_account_id': theirs.id})
    assert resp.status_code == 400 and REFUSED in resp.get_data(as_text=True), resp.get_data(as_text=True)[:300]
    rule = TransactionRule(user_id=demo.id, name='Paint', pattern='paint')
    db.session.add(rule)
    db.session.commit()
    resp = client.put(f'/api/v1/transaction-rules/{rule.id}', headers=auth_headers(demo),
                      json={'auto_account_id': theirs.id})
    assert resp.status_code == 400, resp.get_data(as_text=True)[:300]
    assert db.session.get(TransactionRule, rule.id).auto_account_id is None


def test_a_recurring_bill_cannot_name_outsiders_as_payer_or_sharer(client, db, auth_headers):
    """A bill shows in the list of everyone in `split_with`, so a demo caller must not be able to name a member."""
    from src.models.recurring import RecurringExpense
    member, demo = UserFactory(), UserFactory(is_demo_user=True)
    bill = RecurringExpense(user_id=demo.id, description='Gym', amount=30, frequency='monthly',
                            start_date=datetime(2026, 1, 1), paid_by=demo.id, card_used='Cash', split_method='equal')
    db.session.add(bill)
    db.session.commit()
    for body in ({'paid_by': member.id}, {'split_with': f'{demo.id},{member.id}'}):
        resp = client.put(f'/api/v1/recurring/{bill.id}', headers=auth_headers(demo), json=body)
        assert resp.status_code == 400, (body, resp.get_data(as_text=True)[:300])
    row = db.session.get(RecurringExpense, bill.id)
    assert row.paid_by == demo.id and member.id not in (row.split_with or '')
    ok = client.put(f'/api/v1/recurring/{bill.id}', headers=auth_headers(demo), json={'split_with': demo.id})
    assert ok.status_code == 200, ok.get_data(as_text=True)[:300]
