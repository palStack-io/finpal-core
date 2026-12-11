"""`GET /goals/debt-compare`: What you owe on Accounts reads core's own debt figures (`debt_compare.py`), both orders,
neither recommended (core catch-up Task 8)."""
from decimal import Decimal

from src.extensions import db as _db
from src.models.debt_plan import DebtPlan
from tests.factories import AccountFactory, UserFactory

URL = '/api/v1/goals/debt-compare'


def _debt(user, name, balance, apr, minimum=None, type_='credit'):
    a = AccountFactory(user_id=user.id, name=name, type=type_, balance=-Decimal(str(balance)))
    a.apr = Decimal(str(apr)) if apr is not None else None
    a.min_payment = Decimal(str(minimum)) if minimum is not None else None
    _db.session.commit()
    return a


def test_both_orders_on_the_plans_amount(client, db, auth_headers):
    user = UserFactory()
    visa = _debt(user, 'Visa Credit Card', 800, 19.99, 35)
    loan = _debt(user, 'Student Loan', 14500, 4.5, None, type_='loan')
    store = _debt(user, 'Store Card', 350, 0, 25)
    _db.session.add(DebtPlan(user_id=user.id, method='snowball', monthly_amount=Decimal('250')))
    _db.session.commit()

    c = client.get(URL, headers=auth_headers(user)).get_json()['compare']

    assert c['basis'] == 'plan' and c['monthly_amount'] == 250.0 and c['plan_method'] == 'snowball'
    assert c['orders']['avalanche'] == {'ids': [visa.id, loan.id, store.id], 'months': 72,
                                        'interest_total': 2239.89, 'never': False}
    assert c['orders']['snowball']['ids'][0] == store.id
    assert c['orders']['snowball']['interest_total'] == 2266.4
    assert c['same_for_you'] is False
    assert c['names'][str(visa.id)] == 'Visa Credit Card' and c['debt_count'] == 3


def test_trying_another_amount_and_a_debt_with_no_rate(client, db, auth_headers):
    user = UserFactory()
    a = _debt(user, 'A', 300, 12, 50)
    b = _debt(user, 'B', 400, None, 50)

    c = client.get(URL + '?monthly=200', headers=auth_headers(user)).get_json()['compare']

    assert c['basis'] == 'asked' and c['monthly_amount'] == 200.0
    assert c['compared_ids'] == [a.id] and c['missing_rate_ids'] == [b.id]   # never simulated with a guessed rate
    assert c['orders']['avalanche']['ids'] == [a.id]
    assert c['same_for_you'] is True                                          # one debt: one order
    assert client.get(URL + '?monthly=-5', headers=auth_headers(user)).status_code == 400


def test_a_person_with_no_debts_gets_no_orders(client, db, auth_headers):
    user = UserFactory()
    res = client.get(URL, headers=auth_headers(user))
    assert res.status_code == 200
    c = res.get_json()['compare']
    assert c['orders'] is None and c['debt_count'] == 0 and c['monthly_amount'] is None and c['basis'] is None
    assert c['missing_rate_ids'] == [] and c['plan_method'] is None
