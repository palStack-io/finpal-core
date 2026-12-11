"""A recurring row's month and its dates: ONE table for every server figure that needs it (the mountains' ground, the
Recurring page).

The API accepts six frequencies (`RECURRING_FREQUENCIES`), so all six convert: a fortnightly salary left out would
make every share of "what comes in" wrong.

*** 52/12 AND 365/12, NOT 4 AND 30. *** "Four weeks" is a month only eight times a year; a weekly £60 is £260 a
month, not £240, and these are figures a person checks against their own bank.

*** A DAY THAT DOES NOT EXIST IN A SHORT MONTH IS THE LAST DAY OF IT. *** A monthly rule that began on the 31st lands
on 30 April and on 28 or 29 February; skipping the month would mean its day never comes. A rule's day is its own date
and is never moved off a weekend: finPal cannot know a bank's rule.
"""
from calendar import monthrange
from datetime import datetime
from decimal import Decimal

MONTHLY_FACTOR = {
    'daily': Decimal('365') / Decimal('12'),
    'weekly': Decimal('52') / Decimal('12'),
    'biweekly': Decimal('26') / Decimal('12'),
    'monthly': Decimal('1'),
    'quarterly': Decimal('1') / Decimal('3'),
    'yearly': Decimal('1') / Decimal('12'),
}


def monthly_equivalent(amount, frequency):
    """What `amount` at `frequency` comes to in a month, as a Decimal; None for a frequency finPal cannot convert.

    A blank amount counts as zero (one blank row must not make a whole sum fail); an unknown frequency is None, never
    a guess: a wrong figure is worse than a named gap.
    """
    factor = MONTHLY_FACTOR.get((frequency or '').lower())
    if factor is None:
        return None
    return Decimal(str(amount or 0)) * factor


def _as_date(value):
    return value.date() if isinstance(value, datetime) else value


def _clamped(year, month, day):
    return min(day, monthrange(year, month)[1])


def lands_on(rule, day):
    """True when the recurring rule lands on `day`. A rule that has not begun or has ended never does."""
    start = _as_date(rule.start_date)
    end = _as_date(rule.end_date) if rule.end_date else None
    if day < start or (end is not None and day > end):
        return False
    frequency = (rule.frequency or '').lower()
    if frequency == 'daily':
        return True
    if frequency == 'weekly':
        return (day - start).days % 7 == 0
    if frequency == 'biweekly':
        return (day - start).days % 14 == 0
    months_apart = (day.year - start.year) * 12 + (day.month - start.month)
    if frequency == 'monthly':
        pass
    elif frequency == 'quarterly':
        if months_apart % 3:
            return False
    elif frequency == 'yearly':
        if months_apart % 12:
            return False
    else:
        return False
    return day.day == _clamped(day.year, day.month, start.day)
