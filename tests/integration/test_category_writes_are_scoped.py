"""A category id from the client is checked against what the caller may use, on every write path.

Categories are household property (D-20): a member may file a row under a housemate's category, and
`BudgetService.add_budget` already checks `category.user_id in visible_user_ids(caller)` (D-79). The
other write paths took `category_id`, `auto_category_id` and `parent_id` as a raw foreign key. The
boundary that matters is the demo sandbox: a demo password is published, and `visible_user_ids`
narrows a demo caller to itself. Without the check a demo caller could file rows under, and so read
the name of, a real member's category (the spending summary printed it).

Each test sends a real member's category from a demo caller and expects the write to be refused with
nothing changed. The control at the end keeps D-20: a member may still use a housemate's category.
"""
from datetime import datetime, timedelta

from src.extensions import db as _db
from src.models.budget import Budget
from src.models.category import Category
from src.models.recurring import RecurringExpense
from src.models.transaction import Expense
from src.models.transaction_rule import TransactionRule
from tests.factories import UserFactory

REFUSED = 'Unknown category, or it is not yours.'


def _setup(db):
    member = UserFactory()
    theirs = Category(name='Member private', user_id=member.id)
    demo = UserFactory(is_demo_user=True)
    own = Category(name='Demo own', user_id=demo.id)
    db.session.add_all([theirs, own])
    db.session.commit()
    return member, theirs, demo, own


def _refused(resp):
    assert resp.status_code == 400, resp.get_data(as_text=True)[:300]
    assert REFUSED in resp.get_data(as_text=True)


def test_creating_a_transaction_under_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, _ = _setup(db)
    _refused(client.post('/api/v1/transactions/', headers=auth_headers(demo), json={
        'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'category_id': theirs.id}))
    assert Expense.query.filter_by(user_id=demo.id).count() == 0


def test_editing_a_transaction_onto_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, own = _setup(db)
    exp = Expense(user_id=demo.id, description='Paint', amount=25, date=datetime(2026, 3, 3),
                  category_id=own.id, transaction_type='expense', split_method='equal',
                  paid_by=demo.id, split_with='', card_used='Cash')
    db.session.add(exp)
    db.session.commit()
    _refused(client.put(f'/api/v1/transactions/{exp.id}', headers=auth_headers(demo),
                        json={'category_id': theirs.id}))
    assert db.session.get(Expense, exp.id).category_id == own.id


def test_moving_a_budget_onto_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, own = _setup(db)
    b = Budget(user_id=demo.id, category_id=own.id, amount=100, period='monthly',
               start_date=datetime(2026, 1, 1), active=True)
    db.session.add(b)
    db.session.commit()
    _refused(client.put(f'/api/v1/budgets/{b.id}', headers=auth_headers(demo),
                        json={'category_id': theirs.id}))
    assert db.session.get(Budget, b.id).category_id == own.id


def test_a_recurring_bill_under_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, _ = _setup(db)
    _refused(client.post('/api/v1/recurring/', headers=auth_headers(demo), json={
        'description': 'Gym', 'amount': 30, 'frequency': 'monthly', 'category_id': theirs.id}))
    assert RecurringExpense.query.filter_by(user_id=demo.id).count() == 0


def test_a_subcategory_under_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, _ = _setup(db)
    _refused(client.post('/api/v1/categories/', headers=auth_headers(demo),
                         json={'name': 'Climb in', 'parent_id': theirs.id}))
    assert Category.query.filter_by(user_id=demo.id, name='Climb in').count() == 0


def test_a_rule_that_files_into_anothers_category_is_refused(client, db, auth_headers):
    _, theirs, demo, own = _setup(db)
    _refused(client.post('/api/v1/transaction-rules/', headers=auth_headers(demo), json={
        'name': 'Paint', 'pattern': 'paint', 'auto_category_id': theirs.id}))
    assert TransactionRule.query.filter_by(user_id=demo.id).count() == 0

    rule = TransactionRule(user_id=demo.id, name='Paint', pattern='paint', auto_category_id=own.id)
    db.session.add(rule)
    db.session.commit()
    _refused(client.put(f'/api/v1/transaction-rules/{rule.id}', headers=auth_headers(demo),
                        json={'auto_category_id': theirs.id}))
    assert db.session.get(TransactionRule, rule.id).auto_category_id == own.id


def test_the_spending_summary_never_names_a_category_the_caller_cannot_read(client, db, auth_headers):
    """The read side of the same boundary, for rows written before the write check existed."""
    _, theirs, demo, _ = _setup(db)
    db.session.add(Expense(user_id=demo.id, description='Paint', amount=25, date=datetime(2026, 3, 3),
                           category_id=theirs.id, transaction_type='expense', split_method='equal',
                           paid_by=demo.id, split_with='', card_used='Cash'))
    db.session.commit()
    for group_by in ('category', 'top_category'):
        body = client.get('/api/v1/analytics/spending-summary', headers=auth_headers(demo), query_string={
            'start_date': '2026-03-01', 'end_date': '2026-03-31', 'group_by': group_by}).get_json()
        assert 'Member private' not in str(body), group_by
        assert [g['key'] for g in body['groups']] == [None], group_by
        assert body['total'] == 25.0


def test_a_member_may_still_use_a_housemates_category(client, db, auth_headers):
    """D-20 stays: categories are household property for real members."""
    member, theirs, _, _ = _setup(db)
    housemate = UserFactory()
    resp = client.post('/api/v1/transactions/', headers=auth_headers(housemate), json={
        'description': 'Paint', 'amount': 25, 'date': '2026-03-03', 'category_id': theirs.id})
    assert resp.status_code == 201, resp.get_data(as_text=True)[:300]
    assert Expense.query.filter_by(user_id=housemate.id).one().category_id == theirs.id


def test_a_category_id_that_is_not_a_whole_number_is_refused(client, db, auth_headers):
    """The check and the write must read the same id. int(1.9) is 1 but a database can store 1.9 as 2,
    and True is 1: anything but a whole number (or its digits as text) is refused, never coerced."""
    _, theirs, demo, own = _setup(db)
    for bad in (own.id + 0.9, float(own.id), True, f'{own.id}.0', ' 1', '1e0', [own.id]):
        resp = client.post('/api/v1/transaction-rules/', headers=auth_headers(demo), json={
            'name': 'Paint', 'pattern': 'paint', 'auto_category_id': bad})
        assert resp.status_code == 400, (bad, resp.status_code)
    assert TransactionRule.query.filter_by(user_id=demo.id).count() == 0
    ok = client.post('/api/v1/transaction-rules/', headers=auth_headers(demo), json={
        'name': 'Paint', 'pattern': 'paint', 'auto_category_id': str(own.id)})
    assert ok.status_code in (200, 201), ok.get_data(as_text=True)[:200]


def test_a_zero_category_means_none_on_a_transaction_and_is_refused_on_a_budget(client, db, auth_headers):
    """`category_refused` lets 0 through as "no category". Written as 0 it broke the foreign key at commit on Postgres
    (a 500; found in review 2026-12-11). A transaction stores no category; a budget, which must have one, says so."""
    _, _, demo, own = _setup(db)
    exp = Expense(user_id=demo.id, description='Paint', amount=25, date=datetime(2026, 3, 3), category_id=own.id,
                  transaction_type='expense', split_method='equal', paid_by=demo.id, split_with='', card_used='Cash')
    b = Budget(user_id=demo.id, category_id=own.id, amount=100, period='monthly', start_date=datetime(2026, 1, 1),
               active=True)
    db.session.add_all([exp, b])
    db.session.commit()
    resp = client.put(f'/api/v1/transactions/{exp.id}', headers=auth_headers(demo), json={'category_id': 0})
    assert resp.status_code == 200, resp.get_data(as_text=True)[:300]
    assert db.session.get(Expense, exp.id).category_id is None
    for bad in (0, None, ''):
        resp = client.put(f'/api/v1/budgets/{b.id}', headers=auth_headers(demo), json={'category_id': bad})
        assert resp.status_code == 400, (bad, resp.status_code)
    assert db.session.get(Budget, b.id).category_id == own.id


def test_old_rows_never_name_a_category_the_caller_cannot_read(client, db, auth_headers):
    """Rows and rules written before the write check can still point at another household's category. The
    Analytics overview and the Review guesses must not print that category's name (found in review 2026-12-11; the
    spending summary already had this guard)."""
    from src.models.transaction_rule import TransactionRule
    _, theirs, demo, _ = _setup(db)
    now = datetime.utcnow().replace(hour=9) - timedelta(days=1)
    db.session.add(Expense(user_id=demo.id, description='Paint', amount=25, date=now, category_id=theirs.id,
                           transaction_type='expense', split_method='equal', paid_by=demo.id, split_with='',
                           card_used='Cash'))
    db.session.add(Expense(user_id=demo.id, description='Paint again', amount=10, date=now, category_id=None,
                           transaction_type='expense', split_method='equal', paid_by=demo.id, split_with='',
                           card_used='Cash'))
    db.session.add(TransactionRule(user_id=demo.id, name='Paint', pattern='paint', auto_category_id=theirs.id))
    db.session.commit()
    overview = client.get('/api/v1/analytics/overview', headers=auth_headers(demo), query_string={'window': '30d'})
    assert overview.status_code == 200, overview.get_data(as_text=True)[:300]
    assert 'Member private' not in overview.get_data(as_text=True)
    review = client.get('/api/v1/review/', headers=auth_headers(demo))
    assert review.status_code == 200, review.get_data(as_text=True)[:300]
    assert 'Member private' not in review.get_data(as_text=True)
