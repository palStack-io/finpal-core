"""The Budgets overview's spent total is the ledger's (transactions review 2026-11-18, T-04).

Shown on the demo: demo2's total was 1,630.77 against a ledger of 1,572.87 (Groceries counted twice, inside its own
budget and again inside its parent Food & Dining's), and demo3's was 1,471.35 against 2,052.50 (581.15 of
uncategorised spending left out). Ask's "how's the month" read the same total.
"""
from tests.integration.test_budget_overview_groups import budget, category, overview, spend
from datetime import datetime

from src.models.transaction import Expense
from tests.factories import UserFactory


def _uncategorised(db, user, amount):
    db.session.add(Expense(description='Weekly shop', amount=amount, date=datetime.utcnow(), user_id=user.id,
                           paid_by=user.id, category_id=None, transaction_type='expense', currency_code='USD',
                           split_method='none', card_used='Test Card'))
    db.session.commit()


def test_a_child_with_its_own_budget_is_not_counted_again_in_its_parent(client, auth_headers, db):
    user = UserFactory()
    food = category(db, user, 'Food & Dining', 'flexible')
    groceries = category(db, user, 'Groceries', 'flexible', parent=food)
    budget(db, user, food, 300.0)
    budget(db, user, groceries, 200.0)
    spend(db, user, food, 27.0)
    spend(db, user, groceries, 132.90)

    body = overview(client, user, auth_headers)
    spent = {b['name']: b['spent'] for g in body['groups'] for b in g['budgets']}
    assert spent == {'Food & Dining': 27.0, 'Groceries': 132.9}
    assert body['totals']['actual'] == 159.9


def test_a_child_without_its_own_budget_still_rolls_up(client, auth_headers, db):
    user = UserFactory()
    food = category(db, user, 'Food & Dining', 'flexible')
    takeout = category(db, user, 'Takeout', 'flexible', parent=food)
    budget(db, user, food, 300.0)
    spend(db, user, takeout, 40.0)
    body = overview(client, user, auth_headers)
    assert [b['spent'] for g in body['groups'] for b in g['budgets']] == [40.0]


def test_uncategorised_spending_is_in_the_total_and_in_unsorted(client, auth_headers, db):
    user = UserFactory()
    rent = category(db, user, 'Rent', 'fixed')
    budget(db, user, rent, 1000.0)
    spend(db, user, rent, 1000.0)
    _uncategorised(db, user, 213.45)
    _uncategorised(db, user, 142.60)

    body = overview(client, user, auth_headers)
    assert body['totals']['actual'] == 1356.05
    assert body['totals']['unbudgeted_actual'] == 356.05
    assert body['unsorted']['uncategorised_actual'] == 356.05
    # every listed row is a real category: clients post its id to set a group, and store builds can't take a null
    assert all(c['id'] is not None for c in body['unsorted']['categories'])
    assert body['totals']['actual'] == sum(g['actual'] for g in body['groups']) + body['unsorted']['actual']


def test_a_budget_on_an_unclassified_category_counts_against_the_plan(client, auth_headers, db):
    """D-335: its amount was in `planned`, its spending was not in `budgeted_actual`, so `remaining` overstated."""
    user = UserFactory()
    misc = category(db, user, 'Misc')          # no spending group
    budget(db, user, misc, 300.0)
    spend(db, user, misc, 57.12)
    totals = overview(client, user, auth_headers)['totals']
    assert (totals['planned'], totals['budgeted_actual'], totals['remaining']) == (300.0, 57.12, 242.88)
    assert (totals['actual'], totals['unbudgeted_actual']) == (57.12, 0.0)
