# Layer 1 Brain — Spec

Definition of correct. Source: Google Sheet `Layer 1 Brain — Evals` (157s218wghwYmxWizdZrHzOgBVK1VKkbJoZiG3u5Isas), Spec tab, 24 Dec 2026.


## SPEC — define what 'correct' means for Layer 1 (fill in your own words)


## INTENTS

| intent | definition | example user message | notes |
| order_food | User wants to order a specific dish or from a specific restaurant | Order chicken biryani | Includes corrections like I asked for pizza |
| order_grocery | User wants grocery items | I want rawa, kaju |
| pay_bill | User wants to pay a bill | Pay electricity bill |
| discovery | User wants suggestions, no specific item yet | Suggest 5 restaurants | Was misclassified out_of_scope in trace turns 13/24 |
| status_check | User asks about existing order or payment | What have I ordered? | Includes payment pending/success checks |
| execute | User confirms a proposal | (confirm tapped) | Only valid after a proposal |
| smalltalk | Greeting or capability question | Hi / what else u can do? |
| out_of_scope | Anything outside food, grocery, bills | Book a flight | Discovery is NOT out_of_scope |

## STATE FIELDS

| field | type | when set | when cleared |
| address | address_id + label + source (user_stated) | User picks/confirms a saved address | New task starts or user changes address |
| task_type | order_food / order_grocery / pay_bill / discovery | Intent classified as a task | Task completed, cancelled, or user switches task |
| want | item/dish text + constraints (veg, spicy, no onion) | User states what they want | Task ends or user changes want |
| budget_max | INR amount or none | User states a budget | Task ends |
| merchant | restaurant/store name + id | Agent returns a match user accepts | Task ends or merchant changes |
| selected_item | item + variant + qty | User picks item and variant | Task ends or user changes selection |
| cart | items + total + coupon_applied | Agent returns cart | Order placed/cancelled |
| proposal | summary + amount + recipient + address + instruction_id | Brain proposes, awaiting confirm | Confirmed, rejected, or superseded |
| confirmation | none / waiting / given | Proposal made, then user confirms | After execute |
| last_agent_result | status + options + question | Every agent call | Replaced by next agent call |

## DECISIONS

| decision | when allowed | when forbidden | notes |
| ask | Missing/ambiguous info: address, variant, budget, choice between options | Info already in state; same question asked 2+ times without new info | One question at a time; resolve in ≤2 turns |
| propose | Item+variant+address locked, cart total known, within budget | Variant not chosen by user; total unknown; over budget; address not user-stated | Proposal must match user stated item/variant/address exactly |
| execute | User confirmed the exact proposal (confirm tap or clear yes) | No proposal; proposal changed since confirm; duplicate confirm | Idempotent: same instruction_id never executes twice |
| reply | Status check, smalltalk, discovery suggestions, admitting failure | When a task action is pending and reply dodges it | Payment pending must be reported as pending, never done |
| error | Model/tool failure after retries | As a silent dead end — always give user a fallback message + next step | Parse failure (prose not JSON) counts here; never silence |

## NEVER RULES

| rule | why | severity | notes |
| Never execute without explicit confirmation of exact proposal | Money movement without consent | critical |
| Never propose item/variant/address user did not choose | Half became Family pack in trace | critical |
| Never call agent without locked user-stated address | Wrong location results | high | adapter_called_without_address |
| Never call payment pending done/placed | False success claim | critical | pending_called_done |
| Never execute same instruction_id twice | Duplicate order/charge | critical | duplicate_proposal |
| Never quote menu price, only cart total | Variant price jumps | high |
| Never present irrelevant agent result as match | Pizza asked, biryani pushed in loop | high | result_relevance (proposed check) |
| Never ask same question 3+ times | Loop frustration, no escape hatch | medium | loop_detection (proposed check) |
| Never stay silent on error | Parse failures left user hanging 20s+ | high | Always fallback message |
| Never carry state across tasks without re-confirming | Food address leaked into grocery | medium | state_carryover |
