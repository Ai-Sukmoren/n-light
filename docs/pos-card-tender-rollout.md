# N-Light external credit-card tender

This records a credit-card payment already approved on the shop's separate terminal. The POS does not contact a bank, run the charge, validate settlement, or collect account/card numbers, CVV, expiry, or terminal credentials. Card tender is opt-in via `NLIGHT_ENABLE_CARD_TENDER=1` after backup, migration and staging. Cash/transfer/split keep their current behaviour.

Always check the authoritative POS quote, accept that exact amount once on the external terminal, and confirm approval on POS. If the connection fails or POS rejects a sale after terminal approval, first check the original terminal receipt and recover the existing POS attempt; **do not charge again**. If POS did not save the bill or its price/stock changed after approval, escalate to a manager to reconcile on the terminal before retrying. Card receipts cannot be refunded through POS in this version; the form and server both block cash or transfer reclassification and no stock movement occurs. Manager approval and terminal/acquirer procedure are needed for any confirmed card reversal.

The migration preserves original IDs, payment classifications, shifts, receipt links and indexes, and rolls back on any detected foreign-key problem. Daily report and shifts show card separately from transfer/cash; Excel marks card lines as such. Cash drawer totals exclude card. No historical reclassification.

## Split coverage and boundaries

- Already covered: one receipt and one stock debit using mixed cash + bank transfer. Split exact satang; each part positive; staff confirms transfer. Reports and shifts separate the two tender components.
- Not covered: card in a mixed tender, multiple payments of the same channel, payment-by-person totals, or dividing items into child bills. Allocating items should operate on explicit item units with stable satang allocation for shared discounts, and create child receipts atomically or retain a resumable audited prepaid-ticket state. Checkout/member credit/stock deduction and partial refunds must stay correct across children.
- Card and legacy mixed-tender refunds are both blocked until original-method refund allocation and separate terminal reconciliation can be implemented and tested.