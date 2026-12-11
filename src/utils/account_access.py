"""Which account ids a caller may book a transaction on: one rule for create and edit.

The same boundary as `category_access`: the account's owner must be in `visible_user_ids(caller)`, which is the
household for a member (a housemate may enter a row against another member's card) and the caller alone for a demo
account. Without it a demo caller, whose password is published, could book a row on a real member's account and so
move that account's balance (found in review 2026-12-11). Same answer whether the account is missing or not yours.
"""
from src.extensions import db
from src.models.account import Account
from src.utils.category_access import _whole_number

REFUSED = 'Unknown account, or it is not yours.'


def account_refused(caller_id, account_id):
    """True when `account_id` is set and the caller may not book on it. None means "no account"."""
    if account_id is None:
        return False
    from src.utils.household import visible_user_ids
    whole = _whole_number(account_id)
    if whole is None:
        return True
    account = db.session.get(Account, whole)
    return account is None or account.user_id not in visible_user_ids(caller_id)
