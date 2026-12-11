"""The Investments page's totals (Revamp Wave 3, 2026-11-20): one server sum of each holding's own figures.

`gain_percent` is the total gain over the total put in, never an average of the rows (an average weighs a small
holding the same as a large one), and is None when nothing was put in: that return is undefined, not zero.
"""
from decimal import Decimal

# Codes the feed uses for a price in a currency's minor unit (pence, cents): not a currency we can convert from as is.
_MINOR_UNIT_CODES = {'GBp', 'GBX', 'ZAc', 'ILA'}


def _money(value):
    return Decimal(str(value or 0))


def feed_currency(stock_data):
    """The ISO code the price feed quotes a holding in, or None when it says nothing usable (2026-11-21)."""
    code = (stock_data or {}).get('currency_code') or (stock_data or {}).get('currency')
    if not code or code in _MINOR_UNIT_CODES or len(code) != 3:
        return None
    return code.upper()


def reader_code(user_id):
    """The reader's own currency: every investment total is stated in it."""
    from src.extensions import db
    from src.models.user import User
    user = db.session.get(User, user_id)
    return (user.default_currency_code if user else None) or 'USD'


class _Converter:
    """Each holding's figures restated in the reader's currency. A holding whose currency is not known yet (NULL) is
    read as already in the reader's currency, which is what every page did before holdings had a currency."""

    def __init__(self, to_code):
        self.to = to_code
        self.rates = None
        if to_code:
            from src.utils.currency_converter import RateTable
            self.rates = RateTable()

    def __call__(self, amount, holding):
        code = getattr(holding, 'currency_code', None)
        if not self.to or not code or code == self.to:
            return amount
        return _money(self.rates.convert(_money(amount), code, self.to))


def holding_totals(holdings, to_code=None):
    """`{worth_now, put_in, gain, gain_percent, count}` over the given `Investment` rows, in `to_code` (each holding
    converted from its own currency; with no `to_code`, summed as stored)."""
    conv = _Converter(to_code)
    # From the columns, guarded: `current_price` is nullable, and `current_value` (shares * None) would raise and turn
    # the whole holdings list into a 500 for every client that reads it.
    worth = sum((conv(_money(h.shares) * _money(h.current_price), h) for h in holdings), Decimal('0'))
    put_in = sum((conv(_money(h.shares) * _money(h.purchase_price), h) for h in holdings), Decimal('0'))
    gain = worth - put_in
    percent = float(round(gain / put_in * 100, 2)) if put_in > 0 else None
    return {
        'worth_now': float(round(worth, 2)),
        'put_in': float(round(put_in, 2)),
        'gain': float(round(gain, 2)),
        'gain_percent': percent,
        'count': len(holdings),
    }


def holding_breakdown(holdings, to_code=None, day_moves=None, today=None):
    """The Investments page's pictures (2026-11-21): each holding's put-in, worth and gain, and the worth by sector.

    `share` is the holding's (or sector's) part of the total worth, 0..1, and None when nothing is worth anything yet.
    Sectors come from the price feed; a holding it has no sector for is grouped under `sector: None` ("Not known").
    Every figure is in `to_code` (each holding converted from its own currency). Rows are biggest worth first; a tie keeps symbol order so the page never reshuffles between loads.
    """
    conv = _Converter(to_code)
    rows = []
    for h in holdings:
        worth = conv(_money(h.shares) * _money(h.current_price), h)
        put_in = conv(_money(h.shares) * _money(h.purchase_price), h)
        gain = worth - put_in
        move = (day_moves or {}).get(h.id)
        today_change = conv(_money(h.shares) * _money(move), h) if move is not None else None
        rows.append({
            'id': h.id, 'symbol': h.symbol, 'name': h.name or h.symbol, 'sector': h.sector or None,
            'worth': worth, 'put_in': put_in, 'gain': gain,
            'gain_percent': float(round(gain / put_in * 100, 2)) if put_in > 0 else None,
            'since': h.purchase_date.date().isoformat() if h.purchase_date else None,
            'today_change': today_change,
            'a_year': _a_year(worth, put_in, h.purchase_date, today),
        })
    total = sum((r['worth'] for r in rows), Decimal('0'))

    def share(x):
        return float(round(x / total, 4)) if total > 0 else None

    sectors = {}
    for r in rows:
        sectors[r['sector']] = sectors.get(r['sector'], Decimal('0')) + r['worth']
    by_sector = [{'sector': s, 'worth': float(round(w, 2)), 'share': share(w)}
                 for s, w in sorted(sectors.items(), key=lambda kv: (-kv[1], kv[0] or '￿'))]
    by_holding = [{**r, 'worth': float(round(r['worth'], 2)), 'put_in': float(round(r['put_in'], 2)),
                   'gain': float(round(r['gain'], 2)), 'share': share(r['worth']),
                   'today_change': None if r['today_change'] is None else float(round(r['today_change'], 2))}
                  for r in sorted(rows, key=lambda r: (-r['worth'], r['symbol']))]
    dates = [r['since'] for r in rows if r['since']]
    moved = [r for r in rows if r['today_change'] is not None]
    today_total = None
    if moved:
        change = sum((r['today_change'] for r in moved), Decimal('0'))
        before = sum((r['worth'] for r in moved), Decimal('0')) - change
        today_total = {'change': float(round(change, 2)),
                       'percent': float(round(change / before * 100, 2)) if before > 0 else None,
                       'counted': len(moved), 'of': len(rows)}
    total_put = sum((r['put_in'] for r in rows), Decimal('0'))
    first = min((h.purchase_date for h in holdings if h.purchase_date), default=None)
    return {'by_holding': by_holding, 'by_sector': by_sector, 'held_since': min(dates) if dates else None,
            'today': today_total,
            'a_year': _a_year(total, total_put, first, today) if len(rows) else None,
            'notes': _notes(by_holding)}


def _a_year(worth, put_in, since, today=None):
    """The yearly rate that turns what was put in into what it is worth now, over the time held (a compound
    annual growth rate), in percent. None for under a year held (a few good weeks would read as a huge yearly figure),
    or with nothing put in. For the whole set, from the first purchase, so it is a floor-ish summary, not exact."""
    from datetime import date
    if not since or put_in <= 0 or worth <= 0:
        return None
    days = ((today or date.today()) - since.date()).days
    if days < 365:
        return None
    return float(round(((float(worth) / float(put_in)) ** (365.0 / days) - 1) * 100, 2))


def _notes(rows):
    """What a person looks for first, decided here so every client says the same: one holding carrying a big part of
    the worth (40% or more, with two or more holdings), the best since added, and the one that has fallen most (only when one is below what was put in: the smallest
    gain is still a gain, and calling it the worst read as a loss)."""
    notes = []
    if len(rows) >= 2 and rows[0]['share'] is not None and rows[0]['share'] >= 0.4:
        notes.append({'kind': 'concentrated', 'symbol': rows[0]['symbol'], 'share': rows[0]['share']})
    ranked = sorted((r for r in rows if r['gain_percent'] is not None), key=lambda r: (-r['gain_percent'], r['symbol']))
    if len(ranked) >= 2:
        notes.append({'kind': 'best', 'symbol': ranked[0]['symbol'], 'gain_percent': ranked[0]['gain_percent']})
        if ranked[-1]['gain_percent'] < 0:
            notes.append({'kind': 'worst', 'symbol': ranked[-1]['symbol'], 'gain_percent': ranked[-1]['gain_percent']})
    return notes


def performance(holdings, to_code, period, history_of):
    """What today's holdings were worth on each day of `period` (`1mo`, `6mo`, `1y`): shares held now times each
    day's close, restated in `to_code`. It is NOT the account's past value (buys and sells along the way are not in
    it): it answers "how have the things I own moved", which is what the chart is labelled as.

    `history_of(symbol, period)` returns `[{date, close}]` or None. A holding with no history is left out and named in
    `missing`. Days are the union of every holding's trading days, each holding carrying its last close forward, and
    start on the first day every counted holding has a price."""
    conv = _Converter(to_code)
    series, missing = {}, []
    for h in holdings:
        hist = history_of(h.symbol, period) or []
        closes = {p['date']: _money(p.get('close')) for p in hist if p.get('close')}
        if not closes or _money(h.shares) <= 0:
            missing.append(h.symbol)
            continue
        series[h] = closes
    if not series:
        return {'period': period, 'points': [], 'missing': missing}
    start = max(min(c) for c in series.values())
    days = sorted({d for c in series.values() for d in c if d >= start})
    last = {h: None for h in series}
    points = []
    for d in days:
        total = Decimal('0')
        for h, closes in series.items():
            if d in closes:
                last[h] = closes[d]
            total += conv(_money(h.shares) * (last[h] or Decimal('0')), h)
        points.append({'date': d, 'worth': float(round(total, 2))})
    return {'period': period, 'points': points, 'missing': missing}
