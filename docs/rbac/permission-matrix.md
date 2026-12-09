# Default permission mapping and ceilings

The detailed role definitions in instructions.md §2 are authoritative. This table is a compact index, not an independent grant. A = authorized within business invariants; R = read only; C = conditional/scoped; — = denied. Unlisted/ambiguous actions deny pending clarification. Future capabilities remain inactive. SA permissions fixed; other roles may revoke/regrant only eligible permissions within their ceilings.

| Capability | SA | SM | FM | OM | CM |
|---|---|---|---|---|---|
| Staff/role administration | A | — | — | — | — |
| System audit read/export | C | — | — | — | — |
| Product drafts/descriptive edits | A | A | — | R | A |
| New commercial product publishing | A | A | — | — | — |
| Permitted descriptive publishing | A | A | — | — | C |
| Categories/tags/descriptive variants | A | A | — | R | C |
| Pricing/commercial variants | A | A | — | R | R |
| Product archive/restore | A | A | — | — | — |
| Inventory | C | C | — | R | R |
| Orders | A | A | C | A | — |
| Manual order creation | A | A | — | — | — |
| Unpaid cancellation | C | C | — | C | — |
| Paid cancellation request | C | C | — | C | — |
| Paid cancellation financial review | C | — | C | — | — |
| Packing/eligible dispatch | C | C | — | C | — |
| Return/delivery resolution | C | C | — | C (recommend only) | — |
| Operational exports | C | C | — | C | — |
| Payment transactions | A | R | A | — | — |
| Verified manual payment confirmation | C | — | C | — | — |
| Refund request | C | — | C | — | — |
| Refund approval/execution | C | — | — | — | — |
| Reconciliation/invoices | A | — | C | — | — |
| Financial correction authorization | C | — | — | — | — |
| Financial export | C | — | C | — | — |
| Payment settings/QR/tests/switches | C | — | — | — | — |
| Store availability | C | C | — | — | — |
| Customer information | C | C | C | C | — |
| Website/ordinary media/page SEO | A | A | — | — | C |
| Global appearance | A | A | — | — | — |
| Approved email content | A | A | — | — | C |
| Order notifications | A | A | — | C | — |
| Email transport | A | — | — | — | — |
| Aggregate content analytics | A | C | — | — | C |
| Relevant activity history | A | C | C | C | C |

SA=Super Administrator; SM=Store Manager; FM=Finance Manager; OM=Order Manager; CM=Content Manager. Apply detailed field scopes, approval rules, audit reasons and state transitions from master instructions. No role may bypass universal restrictions. Actual permission IDs and endpoint mappings require B01 evidence and owner review.
