# Broccoli-style N-Light POS parity

N-Light retains its own staff permissions, products, prices, PV/BV rules, refunds and ledger. The shared Broccoli stock is shown read-only, not booked into sellable N-Light inventory. Never copy credentials, customer data, sales history, raw stock, or private brand artwork into the public repository.

| Area | Implementation / release gate |
| --- | --- |
| Register and navigation | Touch-friendly layout, category and in-stock filters, barcode/SKU search, persistent cart and interrupted receipt recovery. |
| Shift and manager view | Open/close, cash in/out with reasons, expected-vs-counted balances, manager history, report links. Enable only after testing with shop procedures. |
| Shared stock | Manager-only read-only mirror; disable visibly when unavailable. Requires an explicit private POS runtime path. |
| Split tender | In progress. Exact satang and separate drawer/transfer balances, safe handling for refunds. |
| Customer display | In progress. Keep buyer identity and payment data out of view. |
| Staff PIN | Needs a N-Light-specific role/device policy before reuse. Do not reuse Broccoli PINs or pairings. |
| SUNMI printing and drawer | Needs the real N-Light device model, device settings and physical tests. Do not point it at Broccoli’s print queue. |
| Promotions, rewards and commissions | Keep N-Light policies. Broccoli rules are not interchangeable and must not be copied. |
| POS stock sync and resale | The mirror is not permission to sell the same stock from two stores. A shared checkout inventory source needs an explicitly designed stock writer. |
