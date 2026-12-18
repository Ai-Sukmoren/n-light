# Broccoli-style N-Light POS parity

N-Light retains its own staff permissions, products, prices, PV/BV rules, refunds and ledger. The shared Broccoli stock is shown read-only, not booked into sellable N-Light inventory. Never copy credentials, customer data, sales history, raw stock, or private brand artwork into the public repository.

| Area | Implementation / release gate |
| --- | --- |
| Register and navigation | Touch-friendly layout, category and in-stock filters, barcode/SKU search, persistent cart and interrupted receipt recovery. |
| Shift and manager view | Open/close, a denomination calculator, cash in/out with reasons, expected-vs-counted balances, manager history, report links. Enable only after testing with shop procedures. |
| Shared stock | Manager-only read-only mirror; disable visibly when unavailable. Requires an explicit private POS runtime path. |
| Split tender | Staged opt-in exact-satang cash+transfer split, separate drawer/transfer totals, no POS refunds until allocation is approved. |
| Customer display | Local display shows only items and totals. Clears on receipt, navigation, logout, reset or offline. |
| Staff PIN | Staged opt-in paired-till cashier PIN with manager password re-check and password fallback; separate N-Light credentials. |
| SUNMI printing and drawer | Needs the real N-Light device model, device settings and physical tests. Do not point it at Broccoli’s print queue. |
| Promotions, rewards and commissions | Keep N-Light policies. Broccoli rules are not interchangeable and must not be copied. |
| POS stock sync and resale | The mirror is not permission to sell the same stock from two stores. A shared checkout inventory source needs an explicitly designed stock writer. |
