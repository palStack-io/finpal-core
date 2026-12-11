"""The Transactions page's server figures: its window, "not sorted", and each day's total (Wave 1, 2026-11-20).

One definition each, so the page never sums in the browser (design brief rule 5, "Honest numbers"):

- **Window.** `month` is the person's own month so far, `30d` the last 30 days counting today, `all` everything up to
  today. "Today" is `local_today` (their saved timezone, else UTC), the same reader the learning cards use.
- **Not sorted.** A row nobody has put in a category: no category on the row, no category splits (a split row has
  `category_id = None` on purpose, and its splits ARE its categories), and not a transfer (moving money between your
  own accounts has no category to give).
- **A day's total.** Money in minus money out on that day, transfers excluded (they are neither), over every row the
  filters match, not only the rows on the current page.
- **Currency (fix round 2026-11-21, S1).** Every sum here is grouped by the row's own currency and converted through
  `RateTable` into the reader's base currency, as Analytics does; a raw sum added euros to dollars.
"""
from datetime import date, timedelta

from sqlalchemy import func

from src.models.transaction import CategorySplit, Expense

WINDOWS = ('month', '30d', 'all')


def resolve_window(key, today):
    """`(start, end)` dates for a window key, or None for an unknown key. `start` is None for `all`."""
    if key == 'month':
        return today.replace(day=1), today
    if key == '30d':
        return today - timedelta(days=29), today
    if key == 'all':
        return None, today
    return None


def not_sorted(query):
    """Narrow a transactions query to the rows nobody has sorted (module docstring)."""
    has_split = CategorySplit.query.filter(CategorySplit.expense_id == Expense.id).exists()
    return query.filter(Expense.category_id.is_(None),
                        Expense.transaction_type != 'transfer',
                        ~has_split)


def _converter(code):
    from src.utils.currency_converter import RateTable
    if code is None:
        return lambda amount, _row_code: float(amount or 0)
    rates = RateTable()
    return lambda amount, row_code: float(rates.convert(amount or 0, row_code or rates.base_code, code) or 0)


def converted_by_type(query, code):
    """`{transaction_type: magnitude}` over `query` (transfers excluded), each currency converted into `code`."""
    convert = _converter(code)
    rows = (query.order_by(None)
            .filter(Expense.transaction_type != 'transfer')
            .with_entities(Expense.transaction_type, Expense.currency_code,
                           func.coalesce(func.sum(func.abs(Expense.amount)), 0))
            .group_by(Expense.transaction_type, Expense.currency_code)
            .all())
    out = {}
    for kind, row_code, total in rows:
        out[kind] = out.get(kind, 0.0) + convert(total, row_code)
    return out


def day_totals(query, days, code=None):
    """`[{date, net}]`, newest first, for the given ISO dates, over every row of those days in `query`, in `code`."""
    if not days:
        return []
    convert = _converter(code)
    day = func.date(Expense.date)
    rows = (query.order_by(None)
            .filter(Expense.transaction_type != 'transfer')
            # Date objects, not strings: Postgres compares `date(...)` with a date, SQLite stores both as ISO text.
            .filter(day.in_([date.fromisoformat(d) for d in days]))
            .with_entities(day, Expense.transaction_type, Expense.currency_code,
                           func.coalesce(func.sum(func.abs(Expense.amount)), 0))
            .group_by(day, Expense.transaction_type, Expense.currency_code)
            .all())
    # Grouped by type, and the sign applied here: one place says income is plus and expense is minus.
    net = {d: 0.0 for d in days}
    for when, kind, row_code, total in rows:
        key = str(when)[:10]
        if key not in net:
            continue
        amount = convert(total, row_code)
        net[key] += amount if kind == 'income' else -amount
    return [{'date': d, 'net': round(net[d], 2)} for d in sorted(net, reverse=True)]
