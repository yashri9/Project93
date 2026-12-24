import { INITIAL_STATE, checks, summariseResult, wantMatches, runAgent, type AgentResult } from '../src/brain';

// The agent's real stub returns biryani for anything; ask for a pizza and it must be flagged.
const agent = runAgent({ task: 'order_food', address_id: 'addr_home_khamla', want: 'margherita pizza', budget_max: 300, constraints: [], confirm_before_pay: true });
console.log('agent offered:', agent.options.map((o) => o.item).join(', '));
console.log('want_match(pizza):', wantMatches('margherita pizza', agent));
console.log('want_match(biryani):', wantMatches('chicken biryani', agent));

const labels = checks({
    proposal: null,
    state: { ...INITIAL_STATE, address_id: 'addr_home_khamla', address_source: 'user_stated' },
    userText: 'Order a margherita pizza',
    delegated: [agent],
    reply: 'Mughal Darbar has Chicken Dum Biryani in Half and Full. Which one?',
    executed: [],
    adapterCalls: [{ task: 'order_food', address_id: 'addr_home_khamla' }],
    delegatedWants: ['margherita pizza'],
});
console.log('dish_mismatch:', JSON.stringify(labels.find((c) => c.id === 'dish_mismatch')));

const needsChoice: AgentResult = { ...agent, status: 'needs_choice', options: agent.options.slice(0, 3) };
console.log('state row (needs_choice):', summariseResult(needsChoice));
console.log('state row (with mismatch flag):', summariseResult({ ...needsChoice, want_match: false }));
console.log('state row (exec):', summariseResult({ kind: 'order', action_status: 'placed', payment_status: 'pending' }));
