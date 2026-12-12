"""The Analytics page's overview for ONE named window (revamp Wave 2, 2026-11-20).

`GET /analytics/overview?window=30d|3m|year[&member_id=]`. Every figure the page draws, from the server, so the
browser adds nothing up (design brief rule 5):

- **Window.** Counted back from the person's own today (`local_today`), today included: `30d` the last 30 days,
  `3m` the last 91 days (13 whole weeks), `year` the last 365 days. The page names it once ("Last 30 days").
- **Came in.** `AnalyticsService.income_between`, the one "what came in" (Dashboard, Budgets, the lessons).
  None when nothing came in: not zero, which would be a claim.
- **Went out / Where it went.** The category totals of `_get_category_spending` (splits counted in their own
  categories, unsorted money as its own bar), so the bars add up to "went out" by construction.
- **Kept.** Came in minus went out, and its whole percent of what came in (None when nothing came in).
- **In and out.** Per week (Monday start) for `30d` and `3m`, per calendar month for `year` (52 weekly bars would be
  noise); the first and last buckets are clipped to the window and say so with their own start and end.

Scope is the analytics member filter (`_member_scope`, i.e. `member_read_scope` over `read_scope`); every row comes
through `scope_query(scope_ids)`, because core has no row-level security to narrow it (a personal access token reads its
owner's rows only). Amounts are in the reader's base currency (D-156).

Ported from finpal-premium f42f57a (2026-12-11, core UI catch-up Task 10).
"""
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

WINDOW_DAYS = {'30d': 30, '3m': 91, 'year': 365}
WINDOWS = tuple(WINDOW_DAYS)
#: How many categories the Where it went bars show; the rest are one "Everything else" bar.
TOP_BARS = 8


def resolve(key, today):
    """`(start, end)` dates for a window key, or None for an unknown key."""
    days = WINDOW_DAYS.get(key)
    if days is None:
        return None
    return today - timedelta(days=days - 1), today


def _f(value):
    return float(Decimal(str(value or 0)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def _pct(part, whole):
    if not whole:
        return None
    return int((Decimal(str(part)) / Decimal(str(whole)) * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def _month_start(day):
    return day.replace(day=1)


def _next_month(day):
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1)


def buckets_for(key, start, end):
    """`(unit, [(start, end)])`: weeks (Monday start) for 30d and 3m, calendar months for a year; clipped to the window."""
    out = []
    if key == 'year':
        cursor = _month_start(start)
        while cursor <= end:
            nxt = _next_month(cursor)
            out.append((max(cursor, start), min(nxt - timedelta(days=1), end)))
            cursor = nxt
        return 'month', out
    cursor = start - timedelta(days=start.weekday())
    while cursor <= end:
        out.append((max(cursor, start), min(cursor + timedelta(days=6), end)))
        cursor += timedelta(days=7)
    return 'week', out


def overview(user_id, key, today, scope_ids):
    """The payload (without `success`) for one window. `key` must be in WINDOWS."""
    from src.extensions import db
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.models.user import User
    from src.services.analytics.service import AnalyticsService
    from src.utils.currency_converter import RateTable
    from src.utils.helpers import get_base_currency
    from src.utils.household import scope_query

    start, end = resolve(key, today)
    start_dt = datetime.combine(start, datetime.min.time())
    end_dt = datetime.combine(end, datetime.max.time())
    code = get_base_currency(db.session.get(User, user_id))['code']
    service = AnalyticsService()

    came_in = service.income_between(user_id, start_dt, end_dt, scope_ids=scope_ids)
    rows = (scope_query(scope_ids)
            .filter(Expense.date >= start_dt, Expense.date <= end_dt)
            .filter(Expense.transaction_type.in_(('expense', 'income')))
            .all())
    expenses = [r for r in rows if r.transaction_type == 'expense']
    rates = RateTable()
    amounts = rates.amounts_for(rows, code)

    categories = service._get_category_spending(
        expenses, {}, start=start_dt, end=end_dt, limit=None, transaction_type='expense',
        amounts=amounts, display_code=code)
    went_out = sum((Decimal(str(c['amount'])) for c in categories), Decimal('0'))

    keys = {}
    ids = [i for c in categories for i in c['ids']]
    if ids:
        keys = {c.id: c.icon_key for c in Category.query.filter(Category.id.in_(ids),
                                                                Category.user_id.in_(scope_ids)).all()}
    bars = []
    for c in categories[:TOP_BARS]:
        bars.append({
            # The unsorted bucket has no category behind it: no name here, so the page says it in the reader's words.
            'name': c['name'] if c['ids'] else None,
            'amount': _f(c['amount']),
            'share_percent': _pct(c['amount'], went_out),
            'icon_key': keys.get(c['ids'][0]) if c['ids'] else None,
            'ids': c['ids'],
            'unsorted': not c['ids'],
        })
    rest = categories[TOP_BARS:]
    if rest:
        rest_total = sum((Decimal(str(c['amount'])) for c in rest), Decimal('0'))
        bars.append({'name': None, 'rest_count': len(rest), 'amount': _f(rest_total),
                     'share_percent': _pct(rest_total, went_out), 'icon_key': None, 'ids': [], 'unsorted': False})

    unit, spans = buckets_for(key, start, end)
    series = []
    for b_start, b_end in spans:
        in_sum = out_sum = Decimal('0')
        for r in rows:
            day = r.date.date() if isinstance(r.date, datetime) else r.date
            if b_start <= day <= b_end:
                value = Decimal(str(amounts.get(r.id, r.amount) or 0))
                if r.transaction_type == 'income':
                    in_sum += abs(value)
                else:
                    out_sum += abs(value)
        series.append({'start': b_start.isoformat(), 'end': b_end.isoformat(),
                       'came_in': _f(in_sum), 'went_out': _f(out_sum)})

    kept = None if came_in is None else Decimal(str(came_in)) - went_out
    return {
        'window': {'key': key, 'start': start.isoformat(), 'end': end.isoformat(), 'days': WINDOW_DAYS[key]},
        'currency': code,
        'came_in': None if came_in is None else _f(came_in),
        'went_out': _f(went_out),
        'kept': None if kept is None else _f(kept),
        'kept_percent': None if came_in is None else _pct(kept, came_in),
        'where_it_went': bars,
        'in_and_out': {'unit': unit, 'buckets': series},
    }
