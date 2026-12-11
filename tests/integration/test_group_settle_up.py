"""`POST /api/v1/groups/<id>/settlements`: record that one member paid another back, in one group.

*** SETTLE UP DID NOT WORK IN CORE. *** The web posted an expense to `/transactions/` with display NAMES as
`paid_by`; the transaction validator refuses a name (it wants a user id), so anyone with a name got a 400, and had it
gone through, the payment would have counted as the payer's spending. Ported from finpal-premium f42f57a
(`api/v1/groups.py` `GroupSettlementRecord`): a Settlement row by user id, never an expense, scoped to the group.

Core's own on top: a settlement row carries `group_id` (added at boot by `schema_reconcile`); a group's balances read
only its own settlements plus the old group-less rows; deleting a group deletes its settlements, which settle nothing
anywhere else.
"""
from datetime import datetime

from src.extensions import db as _db
from src.models.group import Group, Settlement
from src.models.transaction import Expense
from tests.factories import UserFactory


def _group(name, *members):
    group = Group(name=name, created_by=members[0].id)
    for member in members:
        group.members.append(member)
    _db.session.add(group)
    _db.session.commit()
    return group


def _shared(group, payer, amount, members):
    _db.session.add(Expense(
        description='Rent', amount=amount, date=datetime.utcnow(),
        user_id=payer.id, paid_by=payer.id, group_id=group.id,
        split_method='equal', card_used='Test Card',
        transaction_type='expense', currency_code='USD',
        split_with=','.join(m.id for m in members),
    ))
    _db.session.commit()


def _balances(client, group, headers):
    return client.get(f'/api/v1/groups/{group.id}/balances', headers=headers).get_json()['balances']


def test_settling_up_clears_the_line_and_writes_no_spending(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam = UserFactory(name='Sam')
    flat = _group('Flat', alex, sam)
    _shared(flat, sam, 100.0, [alex, sam])                  # Alex owes Sam 50
    headers = auth_headers(alex, password='pw-alex')
    expenses_before = Expense.query.count()

    resp = client.post(f'/api/v1/groups/{flat.id}/settlements', headers=headers,
                       json={'from_id': alex.id, 'to_id': sam.id, 'amount': 50})
    assert resp.status_code == 201, resp.get_json()
    body = resp.get_json()['settlement']
    assert (body['from_id'], body['to_id'], body['amount'], body['group_id']) == (alex.id, sam.id, 50.0, flat.id)

    row = _db.session.get(Settlement, body['id'])
    assert (row.payer_id, row.receiver_id, float(row.amount), row.group_id) == (alex.id, sam.id, 50.0, flat.id)
    assert Expense.query.count() == expenses_before          # never an expense
    assert _balances(client, flat, headers) == []
    assert client.get('/api/v1/groups/settlement', headers=headers).get_json()['you_owe'] == 0


def test_a_settlement_in_one_group_leaves_another_group_alone(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam = UserFactory(name='Sam')
    flat = _group('Flat', alex, sam)
    trip = _group('Trip', alex, sam)
    _shared(flat, sam, 100.0, [alex, sam])                  # Alex owes Sam 50 in Flat
    _shared(trip, sam, 60.0, [alex, sam])                   # and 30 in Trip
    headers = auth_headers(alex, password='pw-alex')

    assert client.post(f'/api/v1/groups/{flat.id}/settlements', headers=headers,
                       json={'from_id': alex.id, 'to_id': sam.id, 'amount': 50}).status_code == 201
    assert _balances(client, flat, headers) == []
    assert [line['amount'] for line in _balances(client, trip, headers)] == [30.0]


def test_an_old_settlement_with_no_group_still_counts(client, db, auth_headers):
    """Rows written before `group_id` existed keep the meaning they had: they count in every shared group."""
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam = UserFactory(name='Sam')
    flat = _group('Flat', alex, sam)
    _shared(flat, sam, 100.0, [alex, sam])
    _db.session.add(Settlement(payer_id=alex.id, receiver_id=sam.id, amount=20.0))
    _db.session.commit()
    headers = auth_headers(alex, password='pw-alex')

    assert [line['amount'] for line in _balances(client, flat, headers)] == [30.0]


def test_only_two_different_members_and_a_real_amount(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam, jo = UserFactory(name='Sam'), UserFactory(name='Jo')
    flat = _group('Flat', alex, sam)
    url = f'/api/v1/groups/{flat.id}/settlements'
    headers = auth_headers(alex, password='pw-alex')

    for payload in (
        {'from_id': alex.id, 'to_id': jo.id, 'amount': 5},         # Jo is not in the group
        {'from_id': alex.id, 'to_id': alex.id, 'amount': 5},       # the same person
        {'from_id': 'Alex', 'to_id': 'Sam', 'amount': 5},          # names, not ids
        {'from_id': alex.id, 'to_id': sam.id, 'amount': 0},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': -5},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': 'lots'},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': 'nan'},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': 'inf'},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': 1e12},
        {'from_id': alex.id, 'to_id': sam.id, 'amount': True},
        {'from_id': alex.id, 'to_id': sam.id},
    ):
        resp = client.post(url, headers=headers, json=payload)
        assert resp.status_code == 400, (payload, resp.status_code)
    assert Settlement.query.count() == 0


def test_a_group_the_caller_is_not_in_is_a_404(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam, jo = UserFactory(name='Sam'), UserFactory(name='Jo')
    theirs = _group('Theirs', sam, jo)
    headers = auth_headers(alex, password='pw-alex')

    resp = client.post(f'/api/v1/groups/{theirs.id}/settlements', headers=headers,
                       json={'from_id': sam.id, 'to_id': jo.id, 'amount': 5})
    assert resp.status_code == 404
    assert Settlement.query.count() == 0


def test_deleting_a_group_deletes_its_settlements_only(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam = UserFactory(name='Sam')
    flat = _group('Flat', alex, sam)
    trip = _group('Trip', alex, sam)
    headers = auth_headers(alex, password='pw-alex')
    for group in (flat, trip):
        assert client.post(f'/api/v1/groups/{group.id}/settlements', headers=headers,
                           json={'from_id': alex.id, 'to_id': sam.id, 'amount': 5}).status_code == 201
    old = Settlement(payer_id=alex.id, receiver_id=sam.id, amount=1.0)
    _db.session.add(old)
    _db.session.commit()

    assert client.delete(f'/api/v1/groups/{flat.id}', headers=headers).status_code == 200
    assert sorted((s.group_id or 0) for s in Settlement.query.all()) == [0, trip.id]
