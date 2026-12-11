"""How much of what came in is already decided: ONE definition of the fixed share (premium fix round 2026-11-21, I2;
ported to core 2026-12-11).

Fixed = the monthly plan of every active budget whose category is `fixed` (weekly x 52 / 12, other periods through
`monthly_set_aside`). Income = what came in during the LAST FULL calendar month (`AnalyticsService.income_between`,
the Dashboard's definition of "came in"). Share = fixed / income.

The "Know your fixed costs" lesson (`learnpal/short_figures._fixed_share`) and the Recurring hero both read this, so they
never print two percents (premium's Recurring once said 35% where its lesson said 38%).
"""
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP


def last_full_month(now=None):
    """(start, end) of the last full calendar month, and this month's start."""
    this_start = (now or datetime.utcnow()).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = this_start - timedelta(seconds=1)
    start = end.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return start, end, this_start


def fixed_share(user_id, now=None):
    """`{fixed, income, ratio, percent, month_start}` (Decimals; `ratio`/`percent` None when nothing came in), or None
    when there is no fixed plan at all."""
    from src.extensions import db
    from src.models.budget import Budget
    from src.models.category import Category
    from src.services.analytics.service import AnalyticsService
    from src.services.budget.sinking import monthly_set_aside

    start, end, _ = last_full_month(now)
    income = Decimal(str(AnalyticsService().income_between(user_id, start, end, scope_ids=[user_id]) or 0))
    fixed = Decimal('0')
    rows = (db.session.query(Budget).join(Category, Category.id == Budget.category_id)
            .filter(Budget.user_id == user_id, Budget.active.is_(True), Category.spending_type == 'fixed').all())
    for budget in rows:
        period = (budget.period or 'monthly').lower()
        amount = Decimal(str(budget.amount or 0))
        fixed += amount * 52 / 12 if period == 'weekly' else Decimal(str(monthly_set_aside(budget.amount, period) or 0))
    if fixed <= 0:
        return None
    ratio = fixed / income if income > 0 else None
    percent = int((ratio * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP)) if ratio is not None else None
    return {'fixed': fixed, 'income': income, 'ratio': ratio, 'percent': percent, 'month_start': start.date()}
