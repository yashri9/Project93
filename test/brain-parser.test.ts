// Stub-provider run for layer 1: does the brain's parser still read the envelope when the reply
// comes back in a gpt-oss shape? No network; fetch is scripted.

import { callModel, parseEnvelope, normalize, INITIAL_STATE } from '../src/brain';

const envelope = {
    intent: 'order_food',
    reply: 'Two saved addresses are called home. Which one?',
    state: { address_id: null, address_label: null, address_source: null, budget_inr: 300, merchant: null, items: [], bill: null, payment_method: null, preferences: [], last_result: null },
    next: 'ask',
    question: 'Which Home address should I use: Khamla or Bengaluru?',
    delegate: null,
    proposal: null,
};

async function run(label: string, message: any) {
    const original = globalThis.fetch;
    (globalThis as any).fetch = async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ model: 'openai/gpt-oss-120b', usage: { total_tokens: 940 }, choices: [{ message }] }),
    });
    try {
        const reply = await callModel({ provider: 'groq', key: 'stub-key', model: 'openai/gpt-oss-120b', system: 's', messages: [{ role: 'user', content: 'order chicken biryani to home under 300' }] });
        const parsed = parseEnvelope(reply.text);
        const env = normalize(parsed, INITIAL_STATE);
        console.log(`${label}: ok intent=${env.intent} next=${env.next} question=${env.question ? 'yes' : 'no'} model=${reply.model} tokens=${reply.tokens}`);
    } catch (error) {
        console.log(`${label}: FAILED - ${(error as Error).message}`);
    } finally {
        globalThis.fetch = original;
    }
}

async function main() {
    console.log('Stub-provider run for layer 1. No network.');
    await run('content-json', { role: 'assistant', content: JSON.stringify(envelope) });
    await run('fenced-prose', { role: 'assistant', content: `Here you go.\n\`\`\`json\n${JSON.stringify(envelope)}\n\`\`\`` });
    await run('reasoning-only', { role: 'assistant', content: '', reasoning: JSON.stringify(envelope) });
    await run('reasoning_content-only', { role: 'assistant', content: '', reasoning_content: JSON.stringify(envelope) });
    await run('both-empty', { role: 'assistant', content: '', reasoning: 'thinking about it...' });
}

main().catch((error) => {
    console.error('HARNESS FAILED:', error);
    process.exit(1);
});
