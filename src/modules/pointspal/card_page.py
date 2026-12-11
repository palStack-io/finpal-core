"""One card's page (2026-11-22 redesign): what it is for, its caps over their own period, the ways to use its points
ranked by value, whether its fee pays for itself, and its recent purchases with the card that would have earned more.

Recent purchases are only the ones from the account linked to this card (`SimpleFinCardLink` -> `accounts.external_id`):
without a link the page says so, rather than listing all of a person's spending as if it were this card's (the old
`/cards/<id>/transactions` did that). Each purchase carries `est_points` (amount x the card's rate for its category) and the
page `recent_points_est`: ESTIMATES from the rates the person entered, labelled so on the page; the statement is the record.
"""
from datetime import datetime, timedelta

from src.modules.pointspal.service import _parse_override_value

RECENT_DAYS = 60
RECENT_MAX = 12


def _months_back(now, count):
    keys, y, m = [], now.year, now.month
    for _ in range(count):
        keys.append(f'{y}-{m:02d}')
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return keys


def card_page(user_id, card_id, now=None):
    from src.extensions import db
    from src.models.account import Account
    from src.models.category import Category
    from src.models.transaction import Expense
    from src.modules.pointspal.caps import cap_rows
    from src.modules.pointspal.category_map import finpal_category_to_slug
    from src.modules.pointspal.home import best_cpp, card_name, card_points, cash_cpp
    from src.modules.pointspal.models import PointsEarnCategory, SimpleFinCardLink, SpendPeriodTotal, UserCard
    from src.modules.pointspal.service import find_category
    from src.modules.pointspal.routes import _ReaderMoney, _wallet_card_dict
    from src.modules.pointspal.service import build_optimizer

    now = now or datetime.utcnow()
    card = UserCard.query.filter_by(id=card_id, user_id=user_id).first()
    if card is None:
        return None
    money = _ReaderMoney(user_id)
    program = card.program
    points = card_points(card, now)
    earn_cats = PointsEarnCategory.query.filter_by(program_id=card.program_id).all() if card.program_id else []
    override = card.get_earn_override() or {}
    # An override is a number, or `{multiplier, cap_amount, cap_period, fallback}` when the person set a cap: read
    # both through the one parser the optimizer uses (a bare float() on the dict was a 500, review 2026-12-11).
    def rate(value):
        return _parse_override_value(value)[0]
    rates = {ec.category: (rate(override[ec.category]) if ec.category in override else float(ec.multiplier))
             for ec in earn_cats}
    rates.update({k: rate(v) for k, v in override.items() if k not in rates})
    caps = {r['category']: r for r in cap_rows(card, now, money)}
    earn = [{'category': cat, 'multiplier': mult, 'cap': caps.get(cat)}
            for cat, mult in sorted(rates.items(), key=lambda kv: (-kv[1], kv[0]))]
    best_for = [row['category'] for row in earn if row['multiplier'] >= 2]

    optimizer = build_optimizer(user_id)
    use_other = None
    other = find_category(optimizer, 'other')
    if other and other['best_card'].get('user_card_id') != card.id and \
            (other['best_card'].get('multiplier') or 1) > rates.get('other', 1.0):
        use_other = {'card_id': other['best_card'].get('user_card_id'),
                     'card_name': other['best_card'].get('card_nickname') or other['best_card'].get('program_name'),
                     'multiplier': other['best_card'].get('multiplier')}

    ways = []
    if program is not None:
        for p in sorted((p for p in (program.transfer_partners or []) if p.est_cpp), key=lambda p: -p.est_cpp):
            ways.append({'kind': 'partner', 'name': p.partner_name, 'cpp': float(p.est_cpp),
                         'value': money(points * p.est_cpp / 100)})
        if not ways and program.tpg_cpp:
            ways.append({'kind': 'valuation', 'name': None, 'cpp': float(program.tpg_cpp),
                         'value': money(points * program.tpg_cpp / 100)})
    ways.append({'kind': 'cash', 'name': None, 'cpp': cash_cpp(program), 'value': money(points * cash_cpp(program) / 100)})
    ways.sort(key=lambda w: -w['cpp'])

    fee = None
    if program is not None and program.annual_fee is not None:
        rows = SpendPeriodTotal.query.filter(SpendPeriodTotal.user_card_id == card.id,
                                             SpendPeriodTotal.period_type == 'monthly',
                                             SpendPeriodTotal.period_key.in_(_months_back(now, 12))).all()
        earned_pts = sum(r.total_pts_earned or 0 for r in rows)
        fee = {'annual_fee_usd': float(program.annual_fee), 'annual_fee': money(program.annual_fee),
               'earned_12m': money(earned_pts * cash_cpp(program) / 100),
               'earned_12m_best': money(earned_pts * best_cpp(program)[0] / 100)}

    links = SimpleFinCardLink.query.filter_by(user_id=user_id, user_card_id=card.id).all()
    recent = None
    if links:
        account_ids = [a.id for a in Account.query.filter(Account.user_id == user_id,
                                                          Account.external_id.in_([l.simplefin_account_id for l in links])
                                                          ).all()]
        recent = []
        if account_ids:
            cutoff = (now - timedelta(days=RECENT_DAYS)).date()
            q = (db.session.query(Expense, Category).outerjoin(Category, Expense.category_id == Category.id)
                 .filter(Expense.user_id == user_id, Expense.account_id.in_(account_ids), Expense.date >= cutoff,
                         Expense.transaction_type == 'expense')
                 .order_by(Expense.date.desc()).limit(RECENT_MAX))
            for expense, category in q.all():
                slug = finpal_category_to_slug(category.name if category else '') or 'other'
                mult = rates.get(slug, rates.get('other', 1.0))
                match = find_category(optimizer, slug)
                better = None
                if match and match['best_card'].get('user_card_id') != card.id and \
                        (match['best_card'].get('multiplier') or 0) > mult:
                    better = {'card_name': match['best_card'].get('card_nickname') or match['best_card'].get('program_name'),
                              'multiplier': match['best_card'].get('multiplier')}
                recent.append({'id': expense.id, 'date': str(expense.date), 'description': expense.description or '',
                               'amount': round(abs(float(expense.amount or 0)), 2), 'category': slug,
                               'multiplier': mult, 'better': better,
                               # An estimate (Harun 2026-11-26): amount x this card's rate for the category, from the rates
                               # the person entered (or the program's). Caps, bonuses and returns are not modelled.
                               'est_points': round(abs(float(expense.amount or 0)) * mult)})

    return {
        'card': _wallet_card_dict(card, money),
        'name': card_name(card),
        'value_currency': money.code,
        'points': points,
        'cash_value': money(points * cash_cpp(program) / 100),
        'best_value': money(points * best_cpp(program)[0] / 100),
        'rates_known': program is not None,
        'best_for': best_for,
        'use_other': use_other,
        'earn': earn,
        'ways': ways,
        'fee': fee,
        'recent': recent,
        'recent_points_est': sum(r['est_points'] for r in recent) if recent is not None else None,
        'linked': bool(links),
        'rates_status': 'stale' if card.user_stale_flag else 'checked',
        'checked_at': card.user_last_verified_at.isoformat() if card.user_last_verified_at else None,
    }
