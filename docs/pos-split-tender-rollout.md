# N-Light mixed cash + transfer tender

Additive migration preserves historic cash/transfer bill records. For mixed payments, the stored legacy payment marker is cash and the non-null split transfer column identifies the mixed payment. Always use the effective method/breakdown exposed by getSale/reports, not the legacy marker; the cash amount is the total minus the transfer portion. Sale price, VAT/discount logic, stock, and member credits are otherwise unchanged.

This opt-in POS flow records payments staff already received and checked. It does not send bank transfers or verify a bank statement. Both parts must be positive integer satang and sum exactly to the authoritative total. Cash change is based only on the cash portion. The cashier must explicitly confirm the transfer. Refunds of mixed bills are blocked until allocation and reversal are designed, on both the form and server.

## Register integration
1. Pass `splitTenderEnabled={process.env.NLIGHT_ENABLE_SPLIT_TENDER === "1"}` from the authenticated POS page to Register. Leave it off unless rollout is intended; backend independently enforces this.
2. Import SplitTender component and deriveSplitTender/EMPTY_SPLIT_TENDER. Add an optional "split" payment method and split draft state, add the corresponding radio option only when enabled. Render the component after the server quote is ready, passing total in satang and disabled while submitting.
3. Derive the selected split payment from the server quote and draft. For split, block final confirmation if no payment object exists; submit the derived payment object instead of the legacy cash/transfer payload. Never persist the draft or confirmed checkbox across a recovered cart, do not start any payment action during recovery, and preserve the existing idempotency key for receipt recovery.
4. Reset mixed tender draft on changing method, changing the basket/member quote, or receiving a price_changed response. Do not derive a split from stale quote state; rely on server price checks as well.
5. Exclude this tender from any automatic “bank confirmed” customer-display messages. Ordinary staff-confirmed on-screen payment references remain read-only.

This branch contains the validated backend and standalone UI, not changes to Register. Before rollout, verify the consumer UI, receipt, disconnected/retried checkout, and daily and shift reconciliation on a synthetic DB.