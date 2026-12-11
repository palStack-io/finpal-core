"""Who owes the caller and whom the caller owes, summed once on the server (Revamp Wave 3, 2026-11-20).

Reads each group's simplified debts (`calculate_group_balances`). Lines are matched on user ids, never display names,
since two members can share a name. One line without ids makes that group's total unsafe, so the group is named in
`unreadable` and none of it is counted: a half-summed group is a wrong figure with no way to see it is wrong.
"""
from decimal import Decimal


def settlement_for(user_id, groups):
    """`groups` maps `(group_id, group_name)` to that group's debt lines."""
    owed = Decimal('0')
    owes = Decimal('0')
    owed_by, you_owe_to, unreadable = [], [], []
    for (group_id, group_name), lines in groups.items():
        if any(not line.get('from_id') or not line.get('to_id') for line in lines):
            unreadable.append(group_name)
            continue
        for line in lines:
            amount = Decimal(str(line['amount']))
            if line['to_id'] == user_id:
                owed += amount
                owed_by.append({'name': line['from'], 'user_id': line['from_id'], 'amount': line['amount'],
                                'group_id': group_id, 'group_name': group_name})
            elif line['from_id'] == user_id:
                owes += amount
                you_owe_to.append({'name': line['to'], 'user_id': line['to_id'], 'amount': line['amount'],
                                   'group_id': group_id, 'group_name': group_name})
    return {'you_owe': float(owes), 'you_are_owed': float(owed), 'owed_by': owed_by, 'you_owe_to': you_owe_to,
            'unreadable': unreadable}
