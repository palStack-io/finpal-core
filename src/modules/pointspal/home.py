"""The pointsPal home (2026-11-22 redesign): every figure the home shows, worked out once, in the reader's currency.

Spec: finPal/docs/superpowers/specs/2026-11-22-pointspal-redesign-design.md. The home follows the module's goal: use
the right card now, see what was missed, use the points at their best value; plus the honest warning when a card
carries interest.

Values: a point's CASH value is its program's `base_cpp` (else 1.0 cent); its best value is the best transfer
partner's `est_cpp`, else the program's published valuation `tpg_cpp`, else the cash value. Cents per point are US
cents, so every value is worked out in dollars and restated in the reader's currency (`_ReaderMoney`).
"""
from collections import defaultdict
from datetime import datetime
from decimal import Decimal

DEFAULT_USE_NOW = ('dining', 'groceries', 'travel', 'other')
USE_NOW_COUNT = 4


def cash_cpp(program):
    return float(program.base_cpp) if program and program.base_cpp else 1.0


def best_cpp(program):
    """(cents, kind): the best value a point of this program reaches, and how ('partner', 'valuation', 'cash')."""
    if program is None:
        return 1.0, 'cash'
    partner = max((p.est_cpp for p in (program.transfer_partners or []) if p.est_cpp), default=None)
    if partner:
        return float(partner), 'partner'
    if program.tpg_cpp:
        return float(program.tpg_cpp), 'valuation'
    return cash_cpp(program), 'cash'


def card_name(card):
    return card.card_nickname or (card.program.program_name if card.program else '')


def card_points(card, now=None):
    """Points this card earned this year (what the app knows it holds; the same window as the card dicts)."""
    from src.modules.pointspal.caps import period_key
    from src.modules.pointspal.models import SpendPeriodTotal
    rows = SpendPeriodTotal.query.filter_by(user_card_id=card.id, period_type='annual',
                                            period_key=period_key('annual', now)).all()
    return int(sum(r.total_pts_earned or 0 for r in rows))


def _interest(user_id, money):
    """The largest owing credit account with an APR: what it costs a month, for the honest warning."""
    from src.models.account import Account
    owing = [a for a in Account.query.filter_by(user_id=user_id, type='credit').all()
             if a.balance is not None and Decimal(str(a.balance)) < 0 and a.apr and Decimal(str(a.apr)) > 0]
    if not owing:
        return None
    acct = max(owing, key=lambda a: -Decimal(str(a.balance)))
    balance = -Decimal(str(acct.balance))
    monthly = (balance * Decimal(str(acct.apr)) / Decimal('1200')).quantize(Decimal('0.01'))
    return {'account': acct.name, 'apr': float(acct.apr), 'balance': float(balance),
            'monthly_interest': float(monthly), 'currency': acct.currency_code or money.code}


def home(user_id, now=None):
    from src.modules.pointspal.caps import cap_rows, period_key
    from src.modules.pointspal.models import SpendPeriodTotal, UserCard
    from src.modules.pointspal.service import find_category
    from src.modules.pointspal.routes import _ReaderMoney, _wallet_card_dict
    from src.modules.pointspal.service import build_optimizer

    now = now or datetime.utcnow()
    money = _ReaderMoney(user_id)
    cards = UserCard.query.filter_by(user_id=user_id).all()
    if not cards:
        return {'has_cards': False, 'value_currency': money.code}

    month_key = period_key('monthly', now)
    by_id = {c.id: c for c in cards}
    month_rows = SpendPeriodTotal.query.filter(SpendPeriodTotal.user_card_id.in_(list(by_id)),
                                               SpendPeriodTotal.period_type == 'monthly',
                                               SpendPeriodTotal.period_key == month_key).all()
    earned_month = int(sum(r.total_pts_earned or 0 for r in month_rows))
    missed_month = int(sum(r.total_pts_missed or 0 for r in month_rows))

    cash_usd = best_usd = 0.0
    points_total = 0
    best_move = None
    for card in cards:
        pts = card_points(card, now)
        points_total += pts
        cash = pts * cash_cpp(card.program) / 100
        cpp, kind = best_cpp(card.program)
        best = pts * cpp / 100
        cash_usd += cash
        best_usd += best
        gain = best - cash
        if pts and gain > 0 and (best_move is None or gain > best_move['_gain']):
            best_move = {'card_id': card.id, 'card_name': card_name(card), 'points': pts, 'kind': kind,
                         'gain': money(gain), '_gain': gain}
    if best_move:
        best_move.pop('_gain')

    caps = [dict(r, card_id=c.id, card_name=card_name(c)) for c in cards for r in cap_rows(c, now, money)]
    near_full = [r for r in caps if r['status'] != 'ok']

    optimizer = build_optimizer(user_id)
    spend = defaultdict(float)
    for r in month_rows:
        spend[r.category] += float(r.total_spent or 0)
    top = [c for c, _ in sorted(spend.items(), key=lambda kv: -kv[1])][:USE_NOW_COUNT] or list(DEFAULT_USE_NOW)
    use_now = []
    for category in top:
        match = find_category(optimizer, category)
        # A "best card" that only earns 1x is not advice: any card does that (2026-11-22 walk: "hotels 1x").
        if not match or (match['best_card'].get('multiplier') or 1) <= 1:
            continue
        best = match['best_card']
        use_now.append({'category': category, 'card_id': best.get('user_card_id'),
                        'card_name': best.get('card_nickname') or best.get('program_name') or '',
                        'multiplier': best.get('multiplier'),
                        'cap_near_full': best.get('cap_status') in ('warning', 'capped')})

    missed = None
    worst = max((r for r in month_rows if (r.total_pts_missed or 0) > 0), key=lambda r: r.total_pts_missed, default=None)
    if worst is not None:
        used = by_id.get(worst.user_card_id)
        match = find_category(optimizer, worst.category)
        better = match['best_card'] if match else None
        same = better is not None and better.get('user_card_id') == worst.user_card_id
        missed = {'points': int(worst.total_pts_missed), 'category': worst.category,
                  'value': money(worst.total_pts_missed * cash_cpp(used.program if used else None) / 100),
                  'card_name': card_name(used) if used else '',
                  'better_card_name': None if (better is None or same) else (
                      better.get('card_nickname') or better.get('program_name')),
                  'better_multiplier': None if (better is None or same) else better.get('multiplier'),
                  'cap_reached': same}

    return {
        'has_cards': True,
        'value_currency': money.code,
        'hero': {'value': money(cash_usd), 'partner_value': money(best_usd), 'points': points_total,
                 'earned_month': earned_month, 'missed_month': missed_month, 'caps_near_full': len(near_full),
                 'expiring': None},
        'use_now': use_now,
        'missed': missed,
        'use_points': {'cash': money(cash_usd), 'best': money(best_usd), 'best_move': best_move},
        'caps_near_full': near_full,
        'interest': _interest(user_id, money),
        'cards': [_wallet_card_dict(c, money) for c in cards],
    }
