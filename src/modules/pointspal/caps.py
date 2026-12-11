"""A card's capped categories, each measured over its OWN cap period (2026-11-22, pointsPal redesign).

The Caps page used to measure every cap against whichever period the viewer picked (monthly by default) and print that
period as the cap's: Amex Gold's annual £25,000 dining cap read "monthly" there and "annual" on My Cards, and its
progress was one month's spend against a year's cap. Here a cap's period is `PointsEarnCategory.cap_period`, and its
spend is the `SpendPeriodTotal` row for that period type and the current key of that period.
"""
from datetime import datetime

NEAR_FULL_PCT = 80.0


def period_key(period_type, now=None):
    now = now or datetime.utcnow()
    if period_type == 'quarterly':
        return f'{now.year}-Q{(now.month - 1) // 3 + 1}'
    if period_type == 'annual':
        return str(now.year)
    return f'{now.year}-{now.month:02d}'


def _resets(period_type, now):
    """The first day of the next period (ISO date): when the cap starts again."""
    if period_type == 'annual':
        return f'{now.year + 1}-01-01'
    if period_type == 'quarterly':
        q_start_month = ((now.month - 1) // 3) * 3 + 1 + 3
        year = now.year + (1 if q_start_month > 12 else 0)
        return f'{year}-{((q_start_month - 1) % 12) + 1:02d}-01'
    month = now.month % 12 + 1
    return f'{now.year + (1 if month == 1 else 0)}-{month:02d}-01'


def cap_rows(card, now=None, money=None):
    """One dict per capped earn category on the card's program, over the cap's own period.

    `money` (a `_ReaderMoney`): caps are set in US dollars in the program data while spend totals are in the person's own
    currency, so the cap is restated in the reader's currency before it is compared (2026-11-22: a $25,000 cap read
    "£25,000" and was measured against pounds)."""
    from src.modules.pointspal.models import PointsEarnCategory, SpendPeriodTotal
    now = now or datetime.utcnow()
    if not card.program_id:
        return []
    rows = []
    for ec in PointsEarnCategory.query.filter_by(program_id=card.program_id).all():
        if not ec.cap_amount:
            continue
        cap_period = ec.cap_period if ec.cap_period in ('monthly', 'quarterly', 'annual') else 'annual'
        spt = SpendPeriodTotal.query.filter_by(user_card_id=card.id, category=ec.category, period_type=cap_period,
                                               period_key=period_key(cap_period, now)).first()
        spent = float(spt.total_spent or 0) if spt else 0.0
        cap = float(money(ec.cap_amount)) if money else float(ec.cap_amount)
        pct = round(spent / cap * 100, 1) if cap else 0.0
        status = 'capped' if pct >= 100 else 'warning' if pct >= NEAR_FULL_PCT else 'ok'
        rows.append({
            'category': ec.category,
            'multiplier': ec.multiplier,
            'fallback': ec.multiplier_fallback or 1.0,
            'cap_amount': cap,
            'cap_period': cap_period,
            'spent': round(spent, 2),
            'pct': pct,
            'status': status,
            'room_left': round(max(0.0, cap - spent), 2),
            'resets': _resets(cap_period, now),
        })
    return rows
