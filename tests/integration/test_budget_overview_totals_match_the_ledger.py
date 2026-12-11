"""The Budgets overview's spent total is the ledger's (transactions review 2026-11-18, T-04).

Shown on the demo: demo2's total was 1,630.77 against a ledger of 1,572.87 (Groceries counted twice, inside its own
budget and again inside its parent Food & Dining's), and demo3's was 1,471.35 against 2,052.50 (581.15 of
uncategorised spending left out). Ask's "how's the month" read the same total.
"""
from tests.integration.test_budget_overview_groups import budget, category, overview, spend
from tests.factories import UserFactory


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

