// Cloudflare Pages Function: AI coach (Groq). Env: GROQ_API_KEY
const CORS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
const J = (status, obj) => new Response(JSON.stringify(obj), { status, headers: CORS });

// Tried in order. Groq retires models over time: https://console.groq.com/docs/deprecations
const MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return new Response('', { status: 200, headers: CORS });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: CORS });
  if (!env.GROQ_API_KEY) return J(500, { error: 'The AI key is not set up on the server.' });
  try {
    const b = await request.json().catch(() => ({}));
    const system = b.system || 'You are a helpful fitness coach.';
    const base = {
      messages: [{ role: 'system', content: system }, ...(b.messages || [])],
      max_completion_tokens: 3000, // leaves room for the model's hidden reasoning
      reasoning_effort: 'low',
      include_reasoning: false,
    };
    if (/only valid json/i.test(system)) base.response_format = { type: 'json_object' }; // meal planner

    let status = 0;
    for (const model of MODELS) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.GROQ_API_KEY },
        body: JSON.stringify({ model, ...base }),
      });
      const data = await res.json().catch(() => ({}));
      const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (res.ok && text) return J(200, { content: [{ type: 'text', text }] });
      status = res.status;
      console.error('Groq', model, res.status, (data.error && data.error.message) || 'empty reply');
      if (status === 401) break; // bad key: another model won't help
    }
    if (status === 401) return J(502, { error: 'The AI key is no longer valid and needs replacing.' });
    if (status === 429) return J(429, { error: 'The AI is busy right now. Try again in a minute.' });
    return J(502, { error: 'The AI is unavailable right now (code ' + status + ').' });
  } catch (e) {
    console.error('chat', e);
    return J(500, { error: 'The AI could not be reached. Try again.' });
  }
}
