"""This month against last month, for the Budgets page's small chart (Harun 2026-11-21: "we need a small graph on the
top to compare this month vs last and clicking categories need to update it").

ONE definition, read from `spending_summary` (the household read scope, splits attributed, money out only):
- `this`: the picked month from its 1st to today (the live month) or to its last day (a past month);
- `last_same_day`: the month before, from its 1st to the same day of the month (capped at its length), so the two bars
  compare like with like while a month is still running;
- `last_total`: the whole month before.
With `category_id`, every figure is that category's TOP category (subcategories roll up, the way a Budgets row with
subcategories and "Where the month went" count them)."""
import calendar
from datetime import datetime


def _root_id(user_id, category_id):
    """The category's TOP category, walking parents only inside the caller's `read_scope`.

    *** CORE HAS NO ROW-LEVEL SECURITY. *** Hosted finPal walked parents with a bare `Category.query.get` because its
    database hides other households' rows. Here the walk stops at the last category the caller may read (the same rule
    as `spending_summary._roll_up_to_top`), so nobody else's category name reaches the answer, and the root always
    matches a `top_category` group key (a root outside the scope would match nothing and read 0)."""
    from src.extensions import db
    from src.models.category import Category
    from src.utils.household import read_scope
    owners = set(read_scope(user_id))
    seen = set()
    cid = category_id
    last = None
    while cid is not None and cid not in seen:
        seen.add(cid)
        c = db.session.get(Category, cid)
        if c is None or c.user_id not in owners:
            return last
        last = c.id
        if not c.parent_id or c.parent_id == c.id:
            return c.id
        cid = c.parent_id
    return last


def _total(user_id, start, end, root):
    from src.services.analytics.spending_summary import GROUP_TOP_CATEGORY, spending_summary
    s = spending_summary(user_id, start, end, GROUP_TOP_CATEGORY)
    if root is None:
        return round(float(s['total']), 2)
    return round(sum(float(g['total']) for g in s['groups'] if g['key'] == root), 2)


def month_compare(user_id, month=None, category_id=None, today=None):
    today = today or datetime.utcnow()
    month = month or today
    live = (month.year, month.month) == (today.year, today.month)
    first = datetime(month.year, month.month, 1)
    last_day = calendar.monthrange(month.year, month.month)[1]
    day = today.day if live else last_day
    prev_year, prev_month = (month.year - 1, 12) if month.month == 1 else (month.year, month.month - 1)
    prev_first = datetime(prev_year, prev_month, 1)
    prev_len = calendar.monthrange(prev_year, prev_month)[1]
    root = _root_id(user_id, category_id) if category_id is not None else None

    this = _total(user_id, first, datetime(month.year, month.month, day), root)
    last_same = _total(user_id, prev_first, datetime(prev_year, prev_month, min(day, prev_len)), root)
    last_total = _total(user_id, prev_first, datetime(prev_year, prev_month, prev_len), root)
    category = None
    if root is not None:
        from src.extensions import db
        from src.models.category import Category
        c = db.session.get(Category, root)
        category = {'id': root, 'name': c.name if c else None}
    return {
        'month': first.strftime('%Y-%m'),
        'previous_month': prev_first.strftime('%Y-%m'),
        'is_current_month': live,
        'day': day,
        'this': this,
        'last_same_day': last_same,
        'last_total': last_total,
        'category': category,
    }


def month_series(user_id, category_id=None, months=6, today=None):
    """The last `months` calendar months, oldest first, for the Budgets row chart (Harun 2026-11-21: "we also need a way
    to see the last few months, maybe a bar chart"): each month's total (the category's TOP category when given), the
    live month to today (`partial: True`), and the plan's average over the finished months."""
    today = today or datetime.utcnow()
    root = _root_id(user_id, category_id) if category_id is not None else None
    out = []
    y, m = today.year, today.month
    keys = []
    for _ in range(max(1, min(int(months), 12))):
        keys.append((y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    for (yy, mm) in reversed(keys):
        live = (yy, mm) == (today.year, today.month)
        last = today.day if live else calendar.monthrange(yy, mm)[1]
        out.append({'month': f'{yy:04d}-{mm:02d}', 'total': _total(user_id, datetime(yy, mm, 1), datetime(yy, mm, last), root),
                    'partial': live})
    finished = [p['total'] for p in out if not p['partial']]
    average = round(sum(finished) / len(finished), 2) if finished else None
    return {'months': out, 'average': average}
