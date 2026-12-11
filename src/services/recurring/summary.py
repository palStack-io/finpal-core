"""The Recurring page's server figures (ported from premium's revamp Wave 2, 2026-11-20; core 2026-12-11).

One definition each, so the page never adds anything up in the browser (design brief rule 5, "Honest numbers"):

- **A row's month.** `monthly_equivalent`: a weekly row is 52/12 of its amount a month, a yearly row 1/12, a daily row
  365/12 (`MONTHLY_FACTOR`, shared with the mountains' ground). A frequency finPal cannot convert gives None and the
  row is named in `unconvertible`, never guessed. Amounts are restated in the reader's currency (`RateTable`, D-156).
- **What goes out on its own each month.** The sum of every ACTIVE row that is not income, by its month. Paused rows
  are not counted: they are not going out.
- **What comes in.** The same sum over active income rows; `share_percent` is going-out over coming-in, a whole
  percent, and None when nothing recurring comes in (no share of nothing). The page prints `fixed_share` instead
  (`services/budget/fixed_share.py`, the lesson's one definition); `share_percent` keeps its meaning for API readers.
- **Next date.** The first day from the person's own today on which the rule lands (`frequency.lands_on`), looking
  ahead `NEXT_DAYS`. A paused or ended rule has none.
- **Sections.** `in` for income, `yearly` for a yearly row that is not income (the Once a year list, with its
  set-aside a month), `out` for the rest.

The rows are exactly the list's rows (`RecurringService.get_all_recurring`), so the hero and the list cannot disagree.

*** CORE HAS NO ROW-LEVEL SECURITY. *** A row's kind reads categories through `read_scope`, never `visible_user_ids`:
for a personal access token that is the caller alone (D-50), where a core household is everyone.
"""
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from src.services.recurring.frequency import lands_on, monthly_equivalent

#: How far ahead a next date is looked for: a yearly rule always lands within a year and a day.
NEXT_DAYS = 366
CENTS = Decimal('0.01')


def _q(value):
    return float(Decimal(str(value)).quantize(CENTS, rounding=ROUND_HALF_UP))


def next_date(rule, today):
    """The next day (today included) on which an active rule lands, or None."""
    if not rule.active or rule.start_date is None:
        return None
    for offset in range(NEXT_DAYS + 1):
        day = today + timedelta(days=offset)
        try:
            if lands_on(rule, day):
                return day
        except (TypeError, ValueError):
            return None
    return None


def section_of(rule):
    if rule.transaction_type == 'income':
        return 'in'
    if (rule.frequency or '').lower() == 'yearly':
        return 'yearly'
    return 'out'


def _spending_type(rule, by_id):
    from src.services.category.spending_type import effective_spending_type
    category = by_id.get(rule.category_id) if rule.category_id else None
    if category is None:
        return None
    return effective_spending_type(category, by_id)


def recurring_summary(rules, user, today):
    """`(summary, per_row)` for the given rules: the hero's figures and each row's own.

    `per_row` is `{id: {monthly_amount, amount_display, next_date, section, spending_type}}`, merged into the list's
    rows by the route.
    """
    from src.models.category import Category
    from src.services.budget.fixed_share import fixed_share
    from src.utils.currency_converter import RateTable
    from src.utils.helpers import get_base_currency
    from src.utils.household import read_scope

    code = get_base_currency(user)['code']
    rates = RateTable()
    by_id = {c.id: c for c in Category.query.filter(Category.user_id.in_(read_scope(user.id))).all()}

    out_total = Decimal('0')
    in_total = Decimal('0')
    counts = {'out': 0, 'in': 0, 'yearly': 0}
    unconvertible = []
    per_row = {}
    for rule in rules:
        section = section_of(rule)
        amount = rates.amount_of(rule, code)
        monthly = monthly_equivalent(amount, rule.frequency)
        if rule.active:
            counts[section] += 1
            if monthly is None:
                unconvertible.append(rule.description)
            elif section == 'in':
                in_total += monthly
            else:
                out_total += monthly
        when = next_date(rule, today)
        per_row[rule.id] = {
            'monthly_amount': None if monthly is None else _q(monthly),
            # In the reader's currency, so the row's "about $65 a month" is the same unit as the hero.
            'amount_display': None if amount is None else _q(amount),
            'next_date': when.isoformat() if when else None,
            'section': section,
            'spending_type': _spending_type(rule, by_id),
        }

    share = None
    if in_total > 0:
        share = int((out_total / in_total * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    canon = fixed_share(user.id)
    summary = {
        'currency': code,
        'going_out_monthly': _q(out_total),
        'coming_in_monthly': _q(in_total) if counts['in'] else None,
        'share_percent': share,
        'fixed_share': None if canon is None or canon['percent'] is None else {
            'percent': canon['percent'], 'fixed_monthly': _q(canon['fixed']), 'income': _q(canon['income']),
            'income_month': canon['month_start'].isoformat()},
        'counts': counts,
        'unconvertible': unconvertible,
        'as_of': today.isoformat(),
    }
    return summary, per_row
