"""The Goals hero's three totals (Harun 2026-11-21, Goals option A "Summit list"): saved toward goals, still to go,
and debt left. ONE definition, on the server, over the goals the caller sees that are still being climbed
(`status == 'active'`; a savings goal already `achieved` also adds to `saved`, since 2026-11-21), each converted from its own currency into the reader's base currency (`RateTable`, as
Analytics and the Transactions totals do; a raw sum would add euros to dollars).

- An `accumulate` goal adds its current amount to `saved` and what is left to its target to `to_go`.
- A `paydown` goal adds what is still owed to `debt_left`: for a debt held as a negative balance (start < 0) that is
  target - current; for a balance that should come down (target < start) it is current - target; never below zero.
Figures come from `GoalService` (`current_amount`, `direction`), the same ones each goal row prints."""
from decimal import Decimal


def goals_summary(goals, svc, base_code):
    from src.utils.currency_converter import RateTable
    rates = RateTable()
    to = base_code or rates.base_code

    def conv(amount, code):
        return Decimal(str(rates.convert(amount or 0, code or rates.base_code, to) or 0))

    saved = to_go = debt = Decimal('0')
    counted = 0
    for goal in goals:
        current = Decimal(str(svc.current_amount(goal)))
        target = Decimal(str(goal.target_amount))
        code = goal.currency_code
        # A savings goal already reached still counts in `saved` (Harun 2026-11-21: a finished holiday fund is money
        # saved); it has nothing to go and is not one of the goals being climbed.
        if goal.status == 'achieved' and svc.direction(goal) != 'paydown':
            saved += conv(max(current, Decimal('0')), code)
            continue
        if goal.status != 'active':
            continue
        if svc.direction(goal) == 'paydown':
            left = (target - current) if goal.start_amount < 0 else (current - target)
            debt += conv(max(left, Decimal('0')), code)
        else:
            saved += conv(max(current, Decimal('0')), code)
            to_go += conv(max(target - current, Decimal('0')), code)
        counted += 1
    q = lambda d: float(d.quantize(Decimal('0.01')))  # noqa: E731
    return {'currency': to, 'saved': q(saved), 'to_go': q(to_go), 'debt_left': q(debt), 'count': counted}
