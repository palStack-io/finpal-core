# Licensing in full

The summary in the README is deliberately short; this is the detail, including what the Premium split means in
practice.

## finPal Core: AGPL-3.0-only

Copyright (c) 2025-2026 palStack LLC.

finPal Core is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
Public License as published by the Free Software Foundation, **version 3 only** (`AGPL-3.0-only`). The full text is
in [LICENSE](../LICENSE).

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for more
details.

In plain words:

- You may use it for any purpose, at home or in a business, at no cost.
- You may change it and share it.
- If you change it and let people use your changed version over a network, you must offer them the source code of
  your version under the same licence. A self-hosted copy that you have not changed needs nothing extra.
- Settings, About in the app links to the source code. If you run a changed copy, point that link at your own source
  with `VITE_SOURCE_URL` when you build the web app.

**What's included in Core:**

- All expense tracking and categorization
- Budgeting with alerts
- Bill splitting and group management
- Investment portfolio tracking
- SimpleFin bank sync
- Multi-currency support
- OIDC/SSO authentication
- All current features you see in this repository

## A commercial licence

If you cannot meet the AGPL's terms, for example because you want to run a modified copy as a service without
publishing your changes, or ship it inside a closed product, palStack LLC offers a commercial licence. See
[COMMERCIAL.md](../COMMERCIAL.md).

## Names and logos

The code licence does not cover the finPal and palStack names and logos. See [TRADEMARKS.md](../TRADEMARKS.md).

## finPal Premium: proprietary, hosted finPal only

The hosted edition at [palstack.io/finpal](https://palstack.io/finpal) adds proprietary features on top of Core
(updated 2026-11-23):

- **Ask**: plain questions answered from your own budget with fixed rules on the server. No AI model reads your money.
- **Your next dollar**: five questions, then the order many people follow, filled in with your money.
- **The Analytics report**: what changed, what stood out, and one thing to try next.
- **Module tracks and mountains**, such as Cards and points with pointsPal.
- **Paid modules**: retirementPal, investmentPal, taxPal and businessTaxPal, coming with paid plans.
- **The phone and tablet app** (iOS, iPadOS and Android), included with hosted finPal. For the finPal you self-host we are building it as a one-time fee, not a subscription (see the README).

Premium features are:

- available only on hosted finPal;
- not open source (proprietary code);
- what funds the work on the free Core;
- not taken from Core: what is in this repository stays here and stays complete.

## Why two editions

Self-hosters get the whole of Core, free, with full control. Hosted subscribers get extra features and support the
work. The hosted edition funds Core; it takes nothing away from it.

Licence questions, or a commercial licence: **licensing@palstack.io**.
