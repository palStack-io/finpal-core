"""`/analytics/trends` in December (found 2026-12-11: it answered 500 all month).

The month's upper bound was `a < b if month < 12 else c`, which Python reads as
`(a < b) if month < 12 else c`: in December the filter got a bare datetime and
SQLAlchemy refused it. The suite only saw it because the calendar reached December,
so this pins the clock to a December day instead of waiting for one.
"""
from datetime import datetime as real_datetime
from decimal import Decimal

from src.services.analytics import service as analytics_service
from src.services.analytics.service import AnalyticsService
from tests.factories import AccountFactory, ExpenseFactory, UserFactory


class _December(real_datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 15, 12, 0, 0)


def test_trends_answer_in_december_and_count_the_month(db, monkeypatch):
    monkeypatch.setattr(analytics_service, 'datetime', _December)
    user = UserFactory()
    account = AccountFactory(user_id=user.id)
    ExpenseFactory(user_id=user.id, account_id=account.id, paid_by=user.id,
                   amount=Decimal('40.00'), date=real_datetime(2026, 12, 3))
    ExpenseFactory(user_id=user.id, account_id=account.id, paid_by=user.id,
                   amount=Decimal('99.00'), date=real_datetime(2027, 1, 2))   # next month: not December's

    trends = AnalyticsService().get_spending_trends(user.id, months=1)

    assert trends == [{'month': '2026-12', 'total': Decimal('40.00')}]
