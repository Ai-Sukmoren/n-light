# POS shift rollout

Migrate the intended database after a backup and before starting the new build. Old sales and returns remain unassigned. Enable `NLIGHT_REQUIRE_POS_SHIFT=1` only after staging; by default billing remains compatible with operators without shifts. A refund belongs to the shift that processes it; transfers are shown but not included in physical cash.

Each staff account owns one shift. This is not physical shared-drawer reconciliation. Managers see team history but cannot close others' shifts. Validate a synthetic cash sale with change, transfer, cash adjustment and refund before turning enforcement on.

Not included: bank settlement, split tender, denominations, manager override, shared cash drawers, SUNMI hardware, or Broccoli customer, historical or business data.