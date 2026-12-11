"""`GET /api/v1/groups/settlement`: who owes the caller and whom the caller owes, summed once on the server.

Groups and group detail read this; the browser adds nothing up. Ported from finpal-premium f42f57a
(`tests/integration/test_wave34_server_figures.py`, the Groups section), plus what core needs on top:

- A person with no groups gets zeros and empty lists, never a 404 (a brand-new self-host has no groups).
- Core has no row-level security and a core household is everyone on the instance, so reading a group is
  gated on membership alone: a housemate's group that the caller is not in is a 404 on `?group_id=` and is
  left out of the caller's totals. A personal access token cannot read this route at all (it is a session
  route, like every other groups route).
"""
from datetime import datetime, timedelta

from src.extensions import db as _db
from src.models.group import Group
from src.models.personal_access_token import SCOPE_READ, PersonalAccessToken
from src.models.transaction import Expense
from tests.factories import UserFactory

URL = '/api/v1/groups/settlement'
ZEROS = {'you_owe': 0.0, 'you_are_owed': 0.0, 'owed_by': [], 'you_owe_to': [], 'unreadable': []}


def _group(name, *members):
    group = Group(name=name, created_by=members[0].id)
    for member in members:
        group.members.append(member)
    _db.session.add(group)
    _db.session.commit()
    return group


def _shared(group, payer, amount, members):
    """One expense paid by `payer`, split equally across `members`."""
    _db.session.add(Expense(
        description='Rent', amount=amount, date=datetime.utcnow(),
        user_id=payer.id, paid_by=payer.id, group_id=group.id,
        split_method='equal', card_used='Test Card',
        transaction_type='expense', currency_code='USD',
        split_with=','.join(m.id for m in members),
    ))
    _db.session.commit()


# ── the sum itself ───────────────────────────────────────────────────────────────────────────────────────────────

def test_settlement_adds_up_only_the_callers_lines():
    from src.services.group.settlement import settlement_for
    lines = {
        (1, 'Flat'): [
            {'from': 'Sam', 'to': 'Alex', 'from_id': 'sam', 'to_id': 'alex', 'amount': 128.4},
            {'from': 'Jo', 'to': 'Sam', 'from_id': 'jo', 'to_id': 'sam', 'amount': 5.0},
        ],
        (2, 'Trip'): [{'from': 'Alex', 'to': 'Jo', 'from_id': 'alex', 'to_id': 'jo', 'amount': 20.1}],
    }
    out = settlement_for('alex', lines)
    assert out['you_are_owed'] == 128.4
    assert out['you_owe'] == 20.1
    assert out['owed_by'] == [{'name': 'Sam', 'user_id': 'sam', 'amount': 128.4, 'group_id': 1, 'group_name': 'Flat'}]
    assert out['you_owe_to'] == [{'name': 'Jo', 'user_id': 'jo', 'amount': 20.1, 'group_id': 2, 'group_name': 'Trip'}]
    assert out['unreadable'] == []


def test_a_line_without_ids_names_the_group_and_counts_none_of_it():
    from src.services.group.settlement import settlement_for
    out = settlement_for('alex', {(3, 'Odd'): [
        {'from': 'Sam', 'to': 'Alex', 'from_id': 'sam', 'to_id': 'alex', 'amount': 9.0},
        {'from': 'Jo', 'to': 'Alex', 'amount': 4.0},
    ]})
    assert out['you_are_owed'] == 0
    assert out['unreadable'] == ['Odd']


# ── the route ────────────────────────────────────────────────────────────────────────────────────────────────────

def test_settlement_no_groups_returns_zeros(client, db, auth_headers):
    """Review Focus 4: a single person with no groups gets zeros, not a 404."""
    alone = UserFactory(password_plain='pw')
    resp = client.get(URL, headers=auth_headers(alone, password='pw'))
    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == ZEROS


def test_settlement_route_only_reads_groups_the_caller_is_in(client, db, auth_headers):
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    other = UserFactory(name='Sam')
    mine = _group('Mine', alex)
    theirs = _group('Theirs', other)
    headers = auth_headers(alex, password='pw-alex')

    assert client.get(URL, headers=headers).status_code == 200
    assert client.get(f'{URL}?group_id={mine.id}', headers=headers).status_code == 200
    assert client.get(f'{URL}?group_id={theirs.id}', headers=headers).status_code == 404
    assert client.get(f'{URL}?group_id=999999', headers=headers).status_code == 404


def test_a_housemates_group_the_caller_is_not_in_stays_out_of_every_figure(client, db, auth_headers):
    """Core has no RLS and a household is everyone, so membership is the only gate. Sam and Jo share a
    group with a real debt in it; Alex shares the instance (the household) but not the group."""
    alex = UserFactory(name='Alex', password_plain='pw-alex')
    sam, jo = UserFactory(name='Sam'), UserFactory(name='Jo')
    flat = _group('Flat', alex, sam)
    _shared(flat, sam, 100.0, [alex, sam])                 # Alex owes Sam 50
    theirs = _group('Sam and Jo', sam, jo)
    _shared(theirs, jo, 80.0, [sam, jo])                   # Sam owes Jo 40: none of Alex's business
    headers = auth_headers(alex, password='pw-alex')

    every = client.get(URL, headers=headers).get_json()
    assert every['you_owe'] == 50.0
    assert every['you_are_owed'] == 0
    assert [line['group_name'] for line in every['you_owe_to']] == ['Flat']
    assert all(line['user_id'] != jo.id for line in every['you_owe_to'] + every['owed_by'])

    assert client.get(f'{URL}?group_id={theirs.id}', headers=headers).status_code == 404
    one = client.get(f'{URL}?group_id={flat.id}', headers=headers).get_json()
    assert one['you_owe'] == 50.0
    assert one['you_owe_to'] == [{'name': 'Sam', 'user_id': sam.id, 'amount': 50.0,
                                  'group_id': flat.id, 'group_name': 'Flat'}]


def test_a_personal_access_token_cannot_read_settlement(client, db):
    """Groups routes are session routes. A read-scoped token is refused, for any group or none."""
    alex = UserFactory(name='Alex')
    sam = UserFactory(name='Sam')
    flat = _group('Flat', alex, sam)
    _shared(flat, sam, 100.0, [alex, sam])
    _, plaintext = PersonalAccessToken.generate(
        user_id=alex.id, name='mcp', scopes=SCOPE_READ, expires_at=datetime.utcnow() + timedelta(days=1))
    _db.session.commit()
    token = {'Authorization': f'Bearer {plaintext}'}

    for url in (URL, f'{URL}?group_id={flat.id}'):
        resp = client.get(url, headers=token)
        assert resp.status_code in (401, 422), (url, resp.status_code, resp.get_json())
