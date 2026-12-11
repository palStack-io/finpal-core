"""The Budgets overview: every figure the Budgets screen and any later screen read for one month.

Moved out of `api/v1/budgets.py` (ported from hosted finPal, where its Ask reads the same totals) so another screen
can read them without importing the web layer, and without re-deriving a single figure (D-101: the server owns the
totals). The route is `{'success': True, **overview_for(user_id, month=month)}`; every key it sent before is unchanged.
"""
import logging
from datetime import datetime, timedelta

from schemas import budget_schema
from src.models.budget import Budget
from src.models.transaction import Expense
from src.services.analytics.service import AnalyticsService
from src.services.budget.pace import days_left, pace_applies, pace_for, per_day
from src.services.budget.sinking import is_sinking_fund, monthly_set_aside
from src.services.category.spending_type import VALID_SPENDING_TYPES

logger = logging.getLogger(__name__)

#: The same three human labels the two clients hold in `spendingGroups.ts`.
#: 'Non-Monthly' for a person; 'non_monthly' for the database.
GROUP_LABELS = {
    'fixed': 'Fixed',
    'flexible': 'Flexible',
    'non_monthly': 'Non-Monthly',
}


def _month_bounds(month):
    """[start, next month's start) for a `date`/`datetime` in that month."""
    start = datetime(month.year, month.month, 1)
    nxt = datetime(month.year + (month.month == 12), month.month % 12 + 1, 1)
    return start, nxt


def overview_for(current_user_id, month=None):
    """The overview payload for one person (everything the route returns except `success`). Raises on failure.

    `month` (a date in the month) picks a calendar month for the Budgets page's month arrows (Harun 2026-11-21: "the
    month filter isn't working"; the overview used to answer only for today's month, so the arrows changed a label and
    nothing else). For a month other than the current one: each budget's spending is that month's
    (`calculate_spent_amount(year, month)`), the plan is the budget's amount (rollover belongs to the live month),
    unbudgeted spending and income are that month's, and there is no pace (`pace`, `days_left`, `per_day` are null:
    a finished month has no days left)."""
    from src.utils.household import visible_user_ids

    now = datetime.utcnow()
    current = month is None or (month.year == now.year and month.month == now.month)
    month_of = now if current else datetime(month.year, month.month, 1)

    budgets = Budget.query.filter(
        Budget.user_id.in_(visible_user_ids(current_user_id)),
        Budget.active == True).all()

    total_budget = 0
    total_spent = 0
    budget_details = []

    for budget in budgets:
        if current:
            spent = budget.get_spent() if hasattr(budget, 'get_spent') else 0
            remaining = budget.get_remaining() if hasattr(budget, 'get_remaining') else budget.amount
            percentage = budget.get_percentage() if hasattr(budget, 'get_percentage') else 0
        else:
            # The same number type the live path returns (`calculate_spent_amount`), so the totals below add up.
            spent = budget.calculate_spent_amount(year=month_of.year, month=month_of.month)
            remaining = budget.amount - spent
            percentage = (_f(spent) / _f(budget.amount) * 100) if _f(budget.amount) > 0 else 0

        total_budget += budget.amount
        total_spent += spent

        # Serialize budget with additional spending info
        budget_dict = budget_schema.dump(budget)
        budget_dict['spent'] = spent
        budget_dict['remaining'] = remaining
        budget_dict['percentage'] = percentage

        budget_details.append(budget_dict)

    total_remaining = total_budget - total_spent

    pace = pace_for() if current else None
    groups, unsorted, group_totals, income_section = _group_by_spending_type(
        budgets, budget_details, visible_user_ids(current_user_id), month_of=month_of)

    # *** None, NEVER 0. *** Zero is a claim that the user earned
    # nothing this month; None says nothing has been recorded yet.
    if current:
        income = AnalyticsService().current_month_income(current_user_id)
    else:
        start, nxt = _month_bounds(month_of)
        income = AnalyticsService().income_between(current_user_id, start, nxt - timedelta(seconds=1))
        # income_between returns a Decimal and the planned total is a float: mixing them was a 500 on every past
        # month with income (review 2026-12-11).
        income = None if income is None else float(income)
    left_to_budget = (None if income is None
                      else round(income - group_totals['planned'], 2))

    return {
        'total_budget': total_budget,
        'total_spent': total_spent,
        'total_remaining': total_remaining,
        'percentage_used': (total_spent / total_budget * 100) if total_budget > 0 else 0,
        'budget_count': len(budgets),
        'budgets': budget_details,
        # Additive. Everything above is the pre-existing contract, which
        # mobile and any script read today.
        'groups': groups,
        'unsorted': unsorted,
        'totals': group_totals,
        'income': income,
        'left_to_budget': left_to_budget,
        # D-189. Its own section: an income budget is not spending, and
        # its columns mean different things from an expense's.
        'income_section': income_section,
        # *** ONE PACE FIGURE FOR THE WHOLE PAYLOAD, NOT ONE PER ROW. ***
        # Every budget shares today's position in the month, so per-row
        # would repeat the same number N times and invite a client to
        # derive its own — and two clients working out "today"
        # independently is worse than for money: a phone in another
        # timezone would draw the mark in a different place from the
        # browser beside it. `pace_applies` decides PER ROW whether the
        # mark means anything, and the client says why in words when it
        # does not.
        'pace': pace,
        # Review of #167: the Budgets hero prints these AS SENT, from the one rule (`days_left`, today
        # counts). `per_day` is null with no plan or nothing left, and the hero says so in words instead.
        'days_left': days_left(pace) if current else None,
        'per_day': (per_day(group_totals['remaining'], pace) if group_totals['planned'] > 0 else None) if current else None,
        # Which month these figures are for, and whether it is the live one (the page's month arrows).
        'month': month_of.strftime('%Y-%m'),
        'is_current_month': current,
    }


def _f(value):
    """Coerce to float for arithmetic.

    `Budget.amount` is a float and `calculate_spent_amount()` returns a
    `Decimal`, so summing them raw raises `TypeError: unsupported operand
    type(s) for -: 'float' and 'decimal.Decimal'`. The pre-existing totals never
    hit it because they only ever ADD to an int accumulator; subtracting one
    from the other is new here.
    """
    return float(value or 0)


def _effective_spending_type(category, by_id):
    """A category's own group, or its parent's, or None.

    *** ONE LEVEL AND NO MORE, MIRRORING `budget.py:72`. *** That rollup reads
    `filter_by(parent_id=self.category_id)` with no recursion, so a budget on a
    grandchild never counts its grandparent's other children. Inheriting across
    two levels here would put that budget in a group whose subtotal the rollup
    never computed, and the page would disagree with the arithmetic underneath
    it. The same rule, and the same one-level limit, as the clients'
    `spendingGroups.ts`.
    """
    if category is None:
        return None
    if category.spending_type in VALID_SPENDING_TYPES:
        return category.spending_type
    if not category.parent_id or category.parent_id == category.id:
        return None
    parent = by_id.get(category.parent_id)
    if parent is None:
        return None
    return parent.spending_type if parent.spending_type in VALID_SPENDING_TYPES else None


def _group_by_spending_type(budgets, budget_details, scope_ids, month_of=None):
    """Split the budgets into the three groups, and report unbudgeted spending.

    *** THE SERVER OWNS THESE TOTALS (D-101). *** Two clients summing
    independently is two chances to disagree with each other and with the
    database, which is the rule that already keeps goal progress server-side.

    *** ALL THREE GROUPS ARE ALWAYS EMITTED, EVEN EMPTY. *** A group that
    vanishes when it has nothing in it makes the page jump around, and a missing
    key and a zero are different things to a client.
    """
    from src.models.category import Category

    all_categories = Category.query.filter(
        Category.user_id.in_(scope_ids)).all()
    by_id = {c.id: c for c in all_categories}

    buckets = {value: [] for value in VALID_SPENDING_TYPES}
    unsorted_budgets = []
    income_budgets = []

    for budget, detail in zip(budgets, budget_details):
        category = by_id.get(budget.category_id)
        # *** AN INCOME BUDGET IS NOT SPENDING AND MUST LEAVE THE EXPENSE SUMS
        # ENTIRELY — D-189. *** Before the `kind` column existed this fell into
        # `unsorted` and was summed as PLANNED SPENDING: on the live demo a
        # £4,500 budget on *Salary* took `totals.planned` from 1,400 to 5,900
        # and `remaining` to 5,554.46, telling the user they had money to spend
        # that they had not earned. `left_to_budget` (income − planned) then
        # subtracted the same row from income, so one row was wrong twice in
        # opposite directions.
        #
        # NULL `kind` is NOT income. It means "not stated", and the totals have
        # to put it somewhere — so it stays with the expenses, which is the safe
        # direction, and nothing on screen calls it an expense.
        if category is not None and category.kind == 'income':
            detail['kind'] = 'income'
            income_budgets.append(detail)
            continue
        detail['kind'] = (category.kind if category is not None else None) or 'expense'
        group = _effective_spending_type(category, by_id)

        # *** A YEARLY Non-Monthly BUDGET IS A SINKING FUND, AND ITS PLANNED
        # FIGURE FOR THIS MONTH IS THE SET-ASIDE, NOT THE WHOLE BILL. *** Owner
        # decision 2026-09-13 (design §10 item 3): a £600 car tax compared
        # against one month always reads as an overspend, and `sinking-funds` —
        # a lesson finPal already ships — tells the user to divide it by twelve.
        # Teaching one thing and computing another is worse than doing neither.
        #
        # `period='yearly'` is the carrier, NOT a reinterpretation of `amount`:
        # nothing in the data distinguishes an annual figure from a monthly one,
        # so silently dividing a user's own number would be D-178's failure with
        # real money attached.
        detail['is_sinking_fund'] = is_sinking_fund(group, detail.get('period'))
        if detail['is_sinking_fund']:
            detail['monthly_set_aside'] = monthly_set_aside(
                detail.get('amount'), detail.get('period'))
            # *** THE ROW AND THE GROUP MEASURE DIFFERENT SPANS, AND BOTH SAY SO.
            # *** `spent` on a yearly budget is the CALENDAR YEAR TO DATE
            # (`get_current_period_dates`), which is what makes the row's own
            # arithmetic hold: "£X of £600 for the year", and `remaining` and
            # `percentage` agree with it.
            #
            # The GROUP is a month — planned is one twelfth — so summing the
            # year's spend into it would compare a month's target against a
            # year's spending and call the difference "remaining". That is
            # D-102's shape: a figure and a caption describing different things.
            # So a sinking fund contributes THIS MONTH's spending to the group,
            # and the year's stays on the row.
            month_of = month_of or datetime.utcnow()
            detail['month_spent'] = round(_f(budget.calculate_spent_amount(
                year=month_of.year, month=month_of.month)), 2)

        (buckets[group] if group else unsorted_budgets).append(detail)

    spend_rows = _spend_by_category(scope_ids, month_of)
    unbudgeted = _unbudgeted_by_group(spend_rows, by_id, budgets)

    groups = []
    for value in VALID_SPENDING_TYPES:
        rows = buckets[value]
        # Whether a pace mark can be read for this group at all. A
        # `non_monthly` group is *resupply that is not monthly* by definition:
        # an annual premium is not "behind" in March, it is not due, and
        # colouring it as behind invents an urgency the data does not support.
        for row in rows:
            row['pace_applies'] = pace_applies(row.get('period'), value)
        # *** BOTH SIDES OF THE GROUP ARE A MONTH. *** A sinking fund contributes
        # its monthly SHARE to `planned` and its THIS-MONTH spending to `actual`
        # — see the note where those are computed. Taking only one of the two
        # would leave `remaining` subtracting a year from a month.
        planned = round(sum(
            (r.get('monthly_set_aside') if r.get('is_sinking_fund')
             and r.get('monthly_set_aside') is not None
             else _f(r['amount']))
            for r in rows), 2)
        actual = round(sum(
            (r.get('month_spent') if r.get('is_sinking_fund')
             and r.get('month_spent') is not None else _f(r['spent']))
            for r in rows), 2)
        groups.append({
            'spending_type': value,
            'label': GROUP_LABELS[value],
            'planned': planned,
            'actual': actual,
            # Negative, never clamped: an overspend rendered as 0 is a lie the
            # user acts on.
            'remaining': round(planned - actual, 2),
            'budgets': rows,
            # *** DELIBERATELY NOT FOLDED INTO `actual`, AND `remaining` DOES
            # NOT MOVE. *** "Remaining" means *left of what you planned*; money
            # you never planned cannot eat a plan it was never in, and adding
            # it would make Fixed read "-1,800 remaining" against a plan of
            # zero. The group reports both figures and the client labels them
            # apart — one number answering two questions is D-102's shape.
            'unbudgeted_actual': unbudgeted[value]['actual'],
            'unbudgeted_categories': unbudgeted[value]['categories'],
        })

    unsorted = _unsorted_section(all_categories, by_id, scope_ids,
                                 unsorted_budgets, spend_rows)

    # *** `actual` IS ALL SPENDING, AND IT DID NOT USED TO BE. *** It summed
    # the groups (built from budgets) plus the unsorted section (classified
    # categories excluded), so "Total Spent" meant *total spent in categories
    # you happen to have budgeted* — 474.28 out of 2,359.72 on the demo. The
    # caption said Total Spent. It is now total spent.
    grouped_actual = round(sum(g['actual'] for g in groups), 2)
    unbudgeted_actual = round(sum(g['unbudgeted_actual'] for g in groups), 2)
    actual = round(grouped_actual + unbudgeted_actual + unsorted['actual'], 2)
    # *** A BUDGET WHOSE CATEGORY HAS NO GROUP IS STILL A BUDGET. *** Its amount was always in `planned`, but its
    # spending was not in `budgeted_actual`, so `remaining` (planned - budgeted_actual) overstated what was left by
    # exactly that spending (found 2026-11-18; D-335). Its spending is already inside
    # `unsorted['actual']`, so `actual` (the ledger) does not change; only the split between budgeted and not does.
    unsorted_budgeted = round(sum(
        (r.get('month_spent') if r.get('is_sinking_fund') and r.get('month_spent') is not None else _f(r['spent']))
        for r in unsorted_budgets), 2)
    budgeted_actual = round(grouped_actual + unsorted_budgeted, 2)
    totals = {
        'planned': round(sum(g['planned'] for g in groups)
                         + sum(_f(r['amount']) for r in unsorted_budgets), 2),
        'actual': actual,
        # Kept apart so the client never has to subtract to recover either.
        'budgeted_actual': budgeted_actual,
        'unbudgeted_actual': round(actual - budgeted_actual, 2),
    }
    # *** OVER THE BUDGETED HALF ONLY, WHICH IS WHAT THE WORD MEANS. *** Against
    # `actual` it would read "you have -959.72 remaining" to somebody who is not
    # over a single budget.
    totals['remaining'] = round(totals['planned'] - budgeted_actual, 2)

    # *** PLANNED INCOME IS ITS OWN SECTION WITH ITS OWN TOTALS, BECAUSE THE
    # COLUMNS MEAN DIFFERENT THINGS. *** "Remaining" on an expense is *still
    # available to spend*; on income it is *still to arrive*. Owner decision,
    # 2026-09-12: show both, labelled -- one figure answering two questions is
    # D-102's shape, the row where a caption said net worth rose 43% while the
    # line fell.
    income_section = {
        'planned': round(sum(_f(r['amount']) for r in income_budgets), 2),
        'received': round(sum(_f(r['spent']) for r in income_budgets), 2),
        'budgets': income_budgets,
    }
    income_section['still_to_come'] = round(
        income_section['planned'] - income_section['received'], 2)
    return groups, unsorted, totals, income_section


def _spend_by_category(scope_ids, month_of=None):
    """This month's expense total per category id.

    Shared by the unbudgeted rows and the unsorted section, which used to ask
    the same question twice — and would have answered it differently the moment
    one of them grew a filter the other did not.
    """
    from sqlalchemy import func
    from src.utils.household import scope_query

    from src.models.transaction import CategorySplit

    period_start, period_end = _month_bounds(month_of or datetime.utcnow())
    in_month = (scope_query(scope_ids)
                .filter(Expense.date >= period_start, Expense.date < period_end)
                .filter(Expense.transaction_type == 'expense'))
    # Uncategorised rows are included (as category None) so the unsorted section can show them and the
    # total is the ledger's: demo3 left 581.15 of uncategorised spending out of its total (review T-04).
    # *** A SPLIT ROW COUNTS ONLY THROUGH ITS PARTS (review 2026-12-11). *** It keeps `category_id` empty and its
    # parts are CategorySplit rows, which each budget already counts; summing the row too put the whole amount in
    # unsorted as well, so the total ran over the ledger.
    whole = (in_month.filter(Expense.has_category_splits.isnot(True))
             .with_entities(Expense.category_id, func.sum(Expense.amount))
             .group_by(Expense.category_id).all())
    parts = (in_month.filter(Expense.has_category_splits.is_(True))
             .join(CategorySplit, CategorySplit.expense_id == Expense.id)
             .with_entities(CategorySplit.category_id, func.sum(CategorySplit.amount))
             .group_by(CategorySplit.category_id).all())
    totals = {}
    for category_id, amount in list(whole) + list(parts):
        totals[category_id] = totals.get(category_id, 0) + (amount or 0)
    return list(totals.items())


def _unbudgeted_by_group(spend_rows, by_id, budgets):
    """Spend in CLASSIFIED categories that no budget covers, per group.

    *** THIS IS THE HALF `_unsorted_section` PROMISED AND DID NOT DELIVER. ***
    Its docstring says unbudgeted spending is shown and not hidden, and then it
    skips every category that HAS a spending type — so on the demo, Housing
    (fixed, 1,800.00) and four flexible categories totalling 85.44 were
    reported by neither the groups nor the unsorted section. The page showed
    "Total Spent 474.28 / 4 on track / 0 over" against 2,359.72 of real
    spending, and Fixed said "Nothing here yet" while holding the rent.

    *** COVERAGE IS THE BUDGET'S OWN QUESTION, NOT AN ID MATCH. ***
    `Budget.matches_expense` rolls a parent budget up over its children
    (`budget.py:72`), so a category whose PARENT is budgeted is covered even
    though no budget names it. Comparing `category_id` against the budgeted set
    would report the child as unbudgeted and double-count it against a total
    that already includes it.
    """
    covered = set()
    for budget in budgets:
        covered.add(budget.category_id)
        for other_id, other in by_id.items():
            if other.parent_id == budget.category_id:
                covered.add(other_id)

    out = {value: {'actual': 0.0, 'categories': []}
           for value in VALID_SPENDING_TYPES}
    for category_id, amount in spend_rows:
        if category_id in covered:
            continue
        category = by_id.get(category_id)
        group = _effective_spending_type(category, by_id)
        if group is None:
            continue          # unclassified — `_unsorted_section` owns it
        bucket = out[group]
        bucket['actual'] += float(amount or 0)
        bucket['categories'].append({
            'id': category.id,
            'name': category.name,
            'actual': round(float(amount or 0), 2),
        })
    for bucket in out.values():
        bucket['actual'] = round(bucket['actual'], 2)
        bucket['categories'].sort(key=lambda c: c['actual'], reverse=True)
    return out


def _unsorted_section(all_categories, by_id, scope_ids, unsorted_budgets,
                      spend_rows=None):
    """Unclassified categories that money has actually left through.

    *** UNBUDGETED SPENDING IS SHOWN, NOT HIDDEN. *** A budget page that lists
    only budgeted categories tells you your spending is under control while
    money leaves elsewhere -- so this section is mandatory, not optional.

    *** BUT ONLY CATEGORIES WITH SPENDING. *** Unsorted is a to-do list; padding
    it with every category nobody has spent against buries the real ones. On the
    demo that is the difference between five rows and a hundred and twenty.
    """
    if spend_rows is None:
        spend_rows = _spend_by_category(scope_ids)

    categories = []
    actual = 0.0
    uncategorised = 0.0
    for category_id, amount in spend_rows:
        if category_id is None:
            # Spending nobody has categorised yet. It is part of what left the household this month, so it is in
            # `actual` (transactions review 2026-11-18, T-04) but NOT in `categories`: clients post each row's id to
            # set its group, and phones already in the stores would choke on a row with no id.
            uncategorised += float(amount or 0)
            continue
        category = by_id.get(category_id)
        if category is None:
            continue
        if _effective_spending_type(category, by_id) is not None:
            continue
        actual += float(amount or 0)
        categories.append({
            'id': category.id,
            'name': category.name,
            'actual': round(float(amount or 0), 2),
        })

    categories.sort(key=lambda c: c['actual'], reverse=True)
    return {
        'count': len(categories),
        'actual': round(actual + uncategorised, 2),
        'categories': categories,
        'uncategorised_actual': round(uncategorised, 2),
        # Budgets whose category is unclassified. Separate from `count`, which
        # counts categories money left through -- a budget with no spending is
        # not a hole in the picture, an unclassified spend is.
        'budget_count': len(unsorted_budgets),
        'budgets': unsorted_budgets,
    }
