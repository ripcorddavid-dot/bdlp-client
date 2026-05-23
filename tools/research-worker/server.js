'use strict';

const http = require('node:http');

const PORT = Number(process.env.BDLP_RESEARCH_WORKER_PORT || process.env.PORT || 8787);
const KIMI_BASE_URL = (process.env.BDLP_KIMI_BASE_URL || process.env.KIMI_BASE_URL || 'https://api.moonshot.ai/v1').replace(/\/+$/, '');
const KIMI_MODEL = process.env.BDLP_KIMI_MODEL || process.env.KIMI_MODEL || 'kimi-k2.6';
const KIMI_API_KEY = process.env.BDLP_KIMI_API_KEY || process.env.KIMI_API_KEY || '';

function limit(value, maxLength) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';

    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error('Request body is too large.'));
        request.destroy();
      }
    });

    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(new Error('Request body must be valid JSON.'));
      }
    });

    request.on('error', reject);
  });
}

function compactPayload(payload) {
  const profile = payload && payload.profile ? payload.profile : {};
  const competitors = Array.isArray(payload.competitors) ? payload.competitors.slice(0, 6) : [];
  const attachments = Array.isArray(payload.attachments) ? payload.attachments.slice(0, 4) : [];
  const queries = Array.isArray(payload.research_queries) ? payload.research_queries.slice(0, 8) : [];

  return {
    business_name: limit(profile.business_name, 160),
    industry: limit(profile.industry, 180),
    target_region: limit(profile.target_region, 180),
    offer_summary: limit(profile.offer_summary, 1200),
    ideal_customer_profile: limit(profile.ideal_customer_profile, 1200),
    qualification_rules: limit(profile.qualification_rules, 900),
    known_competitors: limit(profile.known_competitors, 900),
    brand_voice: limit(profile.brand_voice, 700),
    competitors: competitors.map((item) => ({
      label: limit(item.label || item.name || item.url, 180),
      url: limit(item.url, 260),
      notes: limit(item.notes || item.snippet || '', 500)
    })),
    attachments: attachments.map((item) => ({
      title: limit(item.title || item.filename, 180),
      text: limit(item.text || item.content || item.note, 900)
    })),
    research_queries: queries.map((item) => limit(item, 220))
  };
}

function localBrief(payload) {
  const context = compactPayload(payload);
  const business = context.business_name || 'the business';
  const industry = context.industry || 'the selected market';
  const region = context.target_region || 'the target region';
  const offer = context.offer_summary || 'the current offer';

  return {
    summary: `${business} should use the research pass to validate demand signals in ${industry} across ${region}, then connect those signals back to the offer: ${limit(offer, 220)}.`,
    market_patterns: [
      `Review visible competitors and category language in ${region}.`,
      'Separate strong-fit buyer signals from broad industry noise.',
      'Look for proof, trust, and urgency gaps that content can answer.'
    ],
    competitor_observations: context.competitors.length
      ? context.competitors.map((item) => `${item.label}: review positioning, proof, calls to action, and audience specificity.`)
      : ['No competitor URLs were supplied to the worker. Add competitors in Business Context for stronger comparison.'],
    audience_signals: [
      context.ideal_customer_profile ? `ICP clue: ${limit(context.ideal_customer_profile, 260)}` : 'Ideal customer profile needs more detail.',
      context.qualification_rules ? `Priority rule clue: ${limit(context.qualification_rules, 260)}` : 'Qualification rules need more detail.'
    ],
    content_angles: [
      'Explain the buyer problem in plain language before pitching.',
      'Turn common doubts into educational posts and newsletter sections.',
      'Use local market context to make examples more specific.'
    ],
    priority_actions: [
      'Add or refine competitor URLs before the next research run.',
      'Capture missing ICP and qualification detail in Business Context.',
      'Use the Persona Builder after this brief to translate findings into buyer language.'
    ],
    method: KIMI_API_KEY ? 'Node worker fallback after Kimi response parsing failed.' : 'Node worker local synthesis. Add BDLP_KIMI_API_KEY for Kimi-assisted research.'
  };
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');

  if (start === -1 || end === -1 || end <= start) {
    throw new Error('No JSON object found in Kimi response.');
  }

  return JSON.parse(candidate.slice(start, end + 1));
}

async function callKimi(payload) {
  if (!KIMI_API_KEY) {
    return null;
  }

  const context = compactPayload(payload);
  const prompt = [
    'You are the BDLP research worker. Return strict JSON only.',
    'Shape: {"brief":{"summary":"","market_patterns":[],"competitor_observations":[],"audience_signals":[],"content_angles":[],"priority_actions":[],"method":""}}',
    'Do not invent live facts, statistics, awards, pricing, case studies, or source claims.',
    'When you use a supplied competitor URL, feed URL, article, website, blog, or social source, include the URL in the relevant sentence or list item.',
    'If a useful idea comes only from internal/saved context without a public URL, label it as internal context rather than an external source.',
    'Write plainly: short sentences, concrete observations, no polished filler, no "elevate", "leverage", "seamless", "game changer", or "in today\'s world".',
    'If live evidence is missing, say exactly what should be checked next.',
    '',
    JSON.stringify(context, null, 2)
  ].join('\n');

  const response = await fetch(`${KIMI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KIMI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: KIMI_MODEL,
      stream: false,
      temperature: 1,
      max_tokens: 3500,
      messages: [
        {
          role: 'system',
          content: 'You produce concise, valid JSON for an Astro research workflow.'
        },
        {
          role: 'user',
          content: prompt
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`Kimi returned HTTP ${response.status}.`);
  }

  const data = await response.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  const parsed = extractJsonObject(content);

  if (!parsed.brief || typeof parsed.brief !== 'object') {
    throw new Error('Kimi response did not include a brief object.');
  }

  parsed.brief.method = parsed.brief.method || `Kimi-assisted Node worker using ${KIMI_MODEL}.`;
  return parsed.brief;
}

async function handleResearch(request, response) {
  try {
    const payload = await readJson(request);
    let brief = null;

    try {
      brief = await callKimi(payload);
    } catch (error) {
      brief = localBrief(payload);
      brief.worker_warning = error.message;
    }

    if (!brief) {
      brief = localBrief(payload);
    }

    sendJson(response, 200, { brief });
  } catch (error) {
    sendJson(response, 400, { error: error.message });
  }
}

const server = http.createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }

  if (request.method === 'GET' && request.url === '/health') {
    sendJson(response, 200, {
      ok: true,
      worker: 'bdlp-research-worker',
      node: process.version,
      kimi: Boolean(KIMI_API_KEY)
    });
    return;
  }

  if (request.method === 'POST' && request.url === '/research') {
    handleResearch(request, response);
    return;
  }

  sendJson(response, 404, { error: 'Use POST /research or GET /health.' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`BDLP research worker listening on http://127.0.0.1:${PORT}/research`);
});
