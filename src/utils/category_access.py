"""Which category ids a caller may write: one rule for every write path.

Categories are household property (D-20), so a member may file a row under a housemate's category.
The rule is the one `BudgetService.add_budget` already used (D-79): the category's owner must be in
`visible_user_ids(caller)`, which is the household for a member and the caller alone for a demo
account. A demo password is published, so without this a demo caller could write a real member's
category id into its own rows and then read that category's name back. Every API path that takes a
category id from the client (`category_id`, `auto_category_id`, `parent_id`) asks `category_refused`
before it writes. Same answer whether the category is missing or someone else's.
"""
from src.extensions import db
from src.models.category import Category

REFUSED = 'Unknown category, or it is not yours.'


def _whole_number(value):
    """The id as an int when it is exactly one (an int, or its digits as text), else None.

    Never coerce: `int(1.9)` is 1 while a database stores 1.9 as 2, and `True` is 1, so a coerced check
    would approve one id and the write would store another. Anything else is refused."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.isascii() and value.isdigit():
        return int(value)
    return None


def category_refused(caller_id, category_id):
    """True when `category_id` is set and the caller may not use it. None, '' and 0 mean "no category"."""
    if category_id is None or category_id == '' or (type(category_id) is int and category_id == 0):
        return False
    from src.utils.household import visible_user_ids
    whole = _whole_number(category_id)
    if whole is None:
        return True
    category = db.session.get(Category, whole)
    return category is None or category.user_id not in visible_user_ids(caller_id)


def refused_response(field='category_id'):
    """The 400 every guarded path answers, in the shape `validation_error_response` gives."""
    from src.utils.validation import validation_error_response
    return validation_error_response({field: [REFUSED]})
