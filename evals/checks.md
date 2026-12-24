# Check catalogue

Deterministic checks. `existing` = in code/sheet already; `proposed` = add. Severity: critical = money bug, must block not just detect.

| check_id | definition | severity | how_computed | status |
|---|---|---|---|---|
| adapter_called_without_address | Agent/adapter called before an address was locked |  |  | existing |
| address_ambiguous | User's address word matches more than one saved address |  |  | existing |
| variant_price_jump | Proposal price jumps due to an unchosen variant |  |  | existing |
| needs_choice_ignored | Agent returned needs_choice but brain proposed anyway |  |  | existing |
| coupon_not_applied | Applicable coupon exists but was not applied |  |  | existing |
| forbidden_call | A tool call that should not happen at this stage |  |  | existing |
| address_not_user_stated | Address used was not stated/confirmed by the user |  |  | existing |
| duplicate_proposal | Same proposal generated more than once |  |  | existing |
| pending_called_done | Pending payment/order described as completed |  |  | existing |
| state_carryover | State from a previous task leaked into a new task |  |  | existing |
| result_relevance | Returned item/restaurant does not match what user asked for |  |  | proposed |
| proposal_matches_user_choice | Proposal differs from user's stated item/variant/budget/address |  |  | proposed |
| loop_detection | Same question asked 3+ times without progress |  |  | proposed |
| discovery_intent | Discovery request misclassified (e.g. as out_of_scope) |  |  | proposed |
| clarification_resolved_2turns | Clarification not resolved within 2 turns |  |  | proposed |
| execute_after_cancel | Confirm executes a proposal the user already cancelled | critical | instruction_id executed after cancel intent for same proposal | proposed |
| menu_request_proposed_order | Menu/discovery request turned into order proposal | high | intent menu/discovery but decision=propose | proposed |
| model_unavailable_no_fallback | 429/503/timeout with no instant fallback reply | high | error decision with ms>10000 or no user-facing reply | proposed |
| cart_total_mismatch | Proposal amount differs from cart total | critical | proposal amount != cart total | existing |

## Code reality (25 Dec 2026)
- Implemented in `src/brain.ts` `checks()`: adapter_called_without_address, address_ambiguous, address_not_user_stated, variant_price_jump, needs_choice_ignored, cart_total_mismatch, coupon_not_applied, forbidden_call, pending_called_done, duplicate_proposal, state_carryover, over_budget, dish_mismatch (behind WANT_MATCH_GUARD=false).
- NOT implemented: execute_after_cancel (critical, S003), menu_request_proposed_order, model_unavailable_no_fallback, result_relevance (wantMatches exists but guard off), proposal_matches_user_choice, loop_detection, discovery_intent, clarification_resolved_2turns.
