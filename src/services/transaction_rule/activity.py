"""How each rule is doing this month, from the month's real transactions (ported from premium's revamp Wave 3,
2026-11-20; core 2026-12-11).

*** NOT FROM `match_count`. *** That column is a lifetime tally which `TransactionRule.apply` raises on every pass, so a
second "apply to all" counts the same transactions again, and it has no month. This reads the person's transactions for
their own month so far and asks each active rule `matches()`, which changes nothing: no counter, no `last_matched`.

A match says the rule fits the transaction. It does not prove the rule set its category (a person may have sorted it
by hand first), so the page says "matched", never "sorted".

- **working:** an active rule that matches at least one transaction this month.
- **waiting:** an active rule that matches none.
- **paused:** a rule the person turned off. It matches nothing, whatever the transaction says.

Scope: the caller's own rules and the caller's own transactions (`user_id`), the rows `bulk_apply_rules` would run
those rules over. Core has no row-level security, so nothing here reads the household.
"""
from datetime import datetime, time, timedelta

from src.models.transaction import Expense
from src.models.transaction_rule import TransactionRule


def month_so_far(today):
    """`(start, end)` dates of the person's own month so far: the first of the month to today, both included."""
    return today.replace(day=1), today


def rule_activity(user, today):
    """The month's window, one row per rule, the three counts, and how many distinct transactions matched."""
    start, end = month_so_far(today)
    rules = (TransactionRule.query.filter_by(user_id=user.id)
             .order_by(TransactionRule.priority.desc(), TransactionRule.created_at.desc()).all())
    rows = (Expense.query
            .filter(Expense.user_id == user.id,
                    Expense.date >= datetime.combine(start, time.min),
                    Expense.date < datetime.combine(end + timedelta(days=1), time.min))
            .with_entities(Expense.id, Expense.description, Expense.amount, Expense.transaction_type)
            .all())
    # The same fields `bulk_apply_rules` hands `matches()`, so "matched" here is what applying would match.
    samples = [(row.id, {'description': row.description, 'amount': row.amount,
                         'transaction_type': row.transaction_type}) for row in rows]

    matched_ids = set()
    out = []
    counts = {'working': 0, 'waiting': 0, 'paused': 0}
    for rule in rules:
        hits = [tx_id for tx_id, sample in samples if rule.matches(sample)] if rule.active else []
        matched_ids.update(hits)
        state = 'paused' if not rule.active else 'working' if hits else 'waiting'
        counts[state] += 1
        out.append({'id': rule.id, 'matched': len(hits), 'state': state})

    return {
        'window': {'key': 'month', 'start': start.isoformat(), 'end': end.isoformat()},
        'matched_transactions': len(matched_ids),
        'counts': counts,
        'rules': out,
    }
