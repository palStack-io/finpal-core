"""The Categories page's server figures for the person's month so far (ported from premium's revamp Wave 2,
2026-11-20; core 2026-12-11).

`GET /categories/summary`. One definition each (design brief rule 5):

- **Window.** The person's own month so far (`local_today`): the first of the month to today. The page names it
  ("December so far").
- **A category's amount.** What went out in it this month, splits counted in their own category, restated in the
  reader's currency: `AnalyticsService._get_category_spending(by='id')`, the same aggregation the Analytics bars use,
  keyed by category id rather than merged by name (two housemates' "Groceries" are two rows on this page).
- **Its kind.** Its own spending type, else its parent's (`effective_spending_type`, the Budgets rule); None is
  "not sorted yet", a real state. Income categories (`kind == 'income'`) are not spending and are left out.
- **The split.** Per kind, the sum of its categories' amounts. `share_of_income` is each kind's whole percent of
  what came in this month (`income_between`, the one "what came in"); `share_of_spending` is its percent of the
  money that went out in a SORTED category (the three add to 100). Both None when there is nothing to divide by.

*** CORE HAS NO ROW-LEVEL SECURITY. *** Categories AND money both read `read_scope`: the household for a session,
the caller alone for a personal access token (D-50). Premium reads categories through `visible_user_ids`, which in
core would hand a token every household member's categories.
"""
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

KINDS = ('fixed', 'flexible', 'non_monthly')


def _f(value):
    return float(Decimal(str(value or 0)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def _pct(part, whole):
    if not whole:
        return None
    return int((Decimal(str(part)) / Decimal(str(whole)) * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def category_summary(user_id, today):
    from src.extensions import db
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.models.user import User
    from src.services.analytics.service import AnalyticsService
    from src.services.category.spending_type import effective_spending_type
    from src.utils.helpers import get_base_currency
    from src.utils.household import read_scope, scope_query

    start = today.replace(day=1)
    start_dt = datetime.combine(start, datetime.min.time())
    end_dt = datetime.combine(today, datetime.max.time())
    code = get_base_currency(db.session.get(User, user_id))['code']
    scope_ids = read_scope(user_id)
    service = AnalyticsService()

    expenses = (scope_query(scope_ids)
                .filter(Expense.date >= start_dt, Expense.date <= end_dt)
                .filter(Expense.transaction_type == 'expense')
                .all())
    buckets = service._get_category_spending(
        expenses, {}, start=start_dt, end=end_dt, limit=None, transaction_type='expense',
        display_code=code, by='id')
    by_cat = {b['ids'][0]: Decimal(str(b['amount'])) for b in buckets if b['ids']}
    unsorted_money = sum((Decimal(str(b['amount'])) for b in buckets if not b['ids']), Decimal('0'))

    categories = Category.query.filter(Category.user_id.in_(scope_ids)).all()
    by_id = {c.id: c for c in categories}
    totals = {k: Decimal('0') for k in KINDS}
    rows = []
    unsorted_count = 0
    for c in categories:
        if c.kind == 'income':
            continue
        kind = effective_spending_type(c, by_id)
        amount = by_cat.get(c.id, Decimal('0'))
        if kind in totals:
            totals[kind] += amount
        else:
            unsorted_money += amount
            unsorted_count += 1
        rows.append({'id': c.id, 'amount': _f(amount), 'kind': kind,
                     'inherited': c.spending_type is None and kind is not None})

    came_in = service.income_between(user_id, start_dt, end_dt, scope_ids=scope_ids)
    sorted_out = sum(totals.values(), Decimal('0'))
    return {
        'window': {'key': 'month', 'start': start.isoformat(), 'end': today.isoformat()},
        'currency': code,
        'came_in': None if came_in is None else _f(came_in),
        'groups': {k: {'amount': _f(totals[k]),
                       'share_of_income': None if came_in is None else _pct(totals[k], came_in),
                       'share_of_spending': _pct(totals[k], sorted_out)} for k in KINDS},
        'not_sorted': {'amount': _f(unsorted_money), 'count': unsorted_count},
        'categories': rows,
    }
