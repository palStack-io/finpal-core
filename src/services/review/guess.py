"""finPal's guess for a transaction nobody has sorted, and what the guess is based on (revamp Wave 2, 2026-11-20).

The Review page shows one item at a time with "finPal thinks this is Groceries, because ...". The reason has to be a
fact finPal actually has, so there are exactly two kinds of guess and anything else is no guess at all:

- **history**: earlier transactions with the same description, sorted by a person into one category more often than
  any other (at least `MIN_HISTORY` of them). Reason: "N earlier <description> payments are in <category>".
- **rule**: one of the person's own active rules matches it (`TransactionRule.matches`, read only). Reason: "Your
  rule for '<pattern>' puts it in <category>".

*** READ ONLY. *** `utils.helpers.auto_categorize_transaction` increments `match_count` and commits; a GET must
never write, so it is not used here. No AI, no fuzzy matching: a guess with no reason is not offered (the row then
asks "which category?" with no "Looks right").
"""
from collections import Counter

#: The fewest matching earlier rows that make a history guess.
MIN_HISTORY = 2


def _norm(text):
    return ' '.join((text or '').lower().split())


def guesses_for(rows, user_ids):
    """`{expense_id: guess}` for uncategorised `rows` (Expense objects). A row with no guess is absent."""
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.models.transaction_rule import TransactionRule
    from src.extensions import db

    if not rows:
        return {}
    wanted = {_norm(r.description) for r in rows if _norm(r.description)}
    history = {}
    if wanted:
        found = (db.session.query(db.func.lower(Expense.description), Expense.category_id)
                 .filter(Expense.user_id.in_(user_ids),
                         Expense.category_id.isnot(None),
                         db.func.lower(Expense.description).in_(list(wanted)))
                 .all())
        counts = {}
        for desc, cat in found:
            counts.setdefault(_norm(desc), Counter())[cat] += 1
        for desc, counter in counts.items():
            (cat, n), = counter.most_common(1)
            if n >= MIN_HISTORY:
                history[desc] = (cat, n)

    rules_by_user = {}
    for rule in (TransactionRule.query.filter(TransactionRule.user_id.in_(user_ids),
                                              TransactionRule.active.is_(True),
                                              TransactionRule.auto_category_id.isnot(None))
                 .order_by(TransactionRule.priority.desc()).all()):
        rules_by_user.setdefault(rule.user_id, []).append(rule)

    picks = {}
    for r in rows:
        hit = history.get(_norm(r.description))
        if hit:
            picks[r.id] = {'category_id': hit[0], 'basis': 'history', 'count': hit[1]}
            continue
        data = {'description': r.description or '', 'amount': float(r.amount or 0),
                'transaction_type': r.transaction_type}
        for rule in rules_by_user.get(r.user_id, []):
            if rule.matches(data):
                picks[r.id] = {'category_id': rule.auto_category_id, 'basis': 'rule', 'pattern': rule.pattern}
                break

    # Only categories the reader may see (review 2026-12-11): a rule written before the write check can name another
    # household's category, and the guess must not print it.
    cats = {c.id: c for c in Category.query.filter(Category.id.in_({p['category_id'] for p in picks.values()}),
                                                   Category.user_id.in_(user_ids)).all()} if picks else {}
    out = {}
    for expense_id, pick in picks.items():
        cat = cats.get(pick['category_id'])
        if cat is None:
            continue
        out[expense_id] = {**pick, 'category_name': cat.name, 'icon_key': cat.icon_key,
                           'spending_type': _effective_spending_type(cat)}
    return out


def _effective_spending_type(category):
    """A category's own spending group, or its parent's, or None.

    One level and no more, the same rule as the budgets rollup and the clients' `spendingGroups.ts` (hosted keeps it
    in its budget overview service, which core does not have).
    """
    from src.services.category.spending_type import VALID_SPENDING_TYPES
    if category.spending_type in VALID_SPENDING_TYPES:
        return category.spending_type
    parent = getattr(category, 'parent', None)
    if parent is None or parent.id == category.id:
        return None
    return parent.spending_type if parent.spending_type in VALID_SPENDING_TYPES else None
