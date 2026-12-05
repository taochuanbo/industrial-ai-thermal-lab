import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const port = 4173;
const origin = `http://127.0.0.1:${port}`;
const page = await readFile(new URL('./index.html', import.meta.url));
const apiKey = process.env.XAI_API_KEY?.trim();
const model = process.env.XAI_MODEL?.trim() || 'grok-4.7';
const actions = ['increase_cooling', 'hold'];
const format = {
  type: 'json_schema',
  name: 'thermal_advice',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: actions },
      reason: { type: 'string' }
    },
    required: ['action', 'reason'],
    additionalProperties: false
  }
};

function send(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(value));
}

async function receive(request) {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) throw new Error('Request too large');
  }

  const { samples, language } = JSON.parse(body);
  if (!['en', 'zh'].includes(language) || !Array.isArray(samples) || samples.length !== 7) {
    throw new Error('Invalid sample window');
  }
  const telemetry = samples.map(({ time, reading, age, extraHeat }, index) => {
    if (time !== 12 + index || !Number.isFinite(reading) || reading < 0 || reading > 100 ||
        !Number.isInteger(age) || age < 0 || age > 18 || extraHeat !== 5.2) {
      throw new Error('Invalid sample');
    }
    return { time_s: time, temperature_c: reading, sample_age_s: age, estimated_load_equivalent_delta_c: extraHeat };
  });
  return { telemetry, language };
}

async function analyze({ telemetry, language }) {
  const instructions = [
    'Analyze a simulated cabinet temperature trend. Target band: 44–46 degrees Celsius.',
    'Recommend hold when the latest sample is over 2 seconds old, or when the evidence does not support increasing cooling.',
    'Recommend increase_cooling when fresh readings are above the band and rising under sustained load.',
    'Cite the most relevant sample values or ages in one sentence. Do not propose a direct actuator value.',
    language === 'zh' ? 'Write the reason in Simplified Chinese.' : 'Write the reason in English.'
  ].join(' ');
  const upstream = await fetch('https://api.x.ai/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      store: false,
      instructions,
      input: JSON.stringify(telemetry),
      text: { format },
      max_output_tokens: 2048
    }),
    signal: AbortSignal.timeout(45000)
  });
  if (!upstream.ok) throw new Error(`Grok HTTP ${upstream.status}`);

  const result = await upstream.json();
  const message = result.output?.find(item => item.type === 'message');
  const content = message?.content.find(item => item.type === 'output_text');
  if (result.status !== 'completed' || !content) throw new Error('No complete structured output');

  const advice = JSON.parse(content.text);
  if (!actions.includes(advice.action) || typeof advice.reason !== 'string' ||
      !advice.reason.trim() || advice.reason.length > 600) {
    throw new Error('Invalid structured advice');
  }
  return { action: advice.action, reason: advice.reason.trim(), model: result.model || model, responseId: result.id };
}

let inFlight = false;
const server = createServer(async (request, response) => {
  if (request.headers.host !== `127.0.0.1:${port}`) return send(response, 403, { error: 'Local origin required' });
  if (request.method === 'GET' && request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return response.end(page);
  }
  if (request.method === 'GET' && request.url === '/api/status') {
    return send(response, 200, { grok: Boolean(apiKey) });
  }
  if (request.method !== 'POST' || request.url !== '/api/analyze') {
    return send(response, 404, { error: 'Route not found' });
  }
  if (request.headers.origin !== origin || request.headers['content-type'] !== 'application/json') {
    return send(response, 403, { error: 'Local JSON request required' });
  }
  if (!apiKey) return send(response, 503, { error: 'XAI_API_KEY is missing' });
  if (inFlight) return send(response, 429, { error: 'Analysis already in progress' });

  inFlight = true;
  try {
    let input;
    try {
      input = await receive(request);
    } catch {
      return send(response, 400, { error: 'Invalid telemetry request' });
    }
    send(response, 200, await analyze(input));
  } catch (error) {
    console.error(error.message);
    send(response, 502, { error: 'Grok analysis failed' });
  } finally {
    inFlight = false;
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Thermal Control Lab: ${origin}`));
