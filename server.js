const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';

const ACTIVE_MODEL = 'gemini-3.5-flash-lite';

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function sendJSON(res, status, data) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

async function generateWithGemini(prompt, systemInstruction) {
  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${ACTIVE_MODEL}:generateContent`;

  const payload = {
    contents: [{
      role: 'user',
      parts: [{ text: prompt.trim() }]
    }],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1500
    }
  };

  if (systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction.trim() }]
    };
  }

  let lastError;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22000);

    try {
      console.log(`Gemini attempt ${attempt} using ${ACTIVE_MODEL}`);

      const apiRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      const data = await apiRes.json();

      if (apiRes.ok) {
        const text = data.candidates?.[0]?.content?.parts
          ?.map(part => part.text || '')
          .join('')
          .trim();

        if (!text) {
          throw new Error('Gemini returned an empty response.');
        }

        return text;
      }

      const message =
        data.error?.message || `Gemini returned HTTP ${apiRes.status}`;

      const temporaryError =
        apiRes.status === 429 ||
        apiRes.status === 500 ||
        apiRes.status === 502 ||
        apiRes.status === 503 ||
        apiRes.status === 504;

      if (!temporaryError) {
        const error = new Error(message);
        error.status = apiRes.status;
        throw error;
      }

      lastError = new Error(message);

    } catch (err) {
      lastError = err;

      if (err.status) throw err;

      console.error(`Gemini attempt ${attempt} failed:`, err.message);
    } finally {
      clearTimeout(timeout);
    }

    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }

  throw lastError || new Error('Gemini could not complete the request.');
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJSON(res, 200, {
      status: GEMINI_API_KEY ? 'ready' : 'missing_api_key',
      model: ACTIVE_MODEL,
      timestamp: new Date().toISOString()
    });
  }

  if (pathname === '/api/generate' && req.method === 'POST') {
    if (!GEMINI_API_KEY) {
      return sendJSON(res, 500, {
        success: false,
        error: 'Gemini API key is missing from server settings.'
      });
    }

    try {
      let body = '';

      for await (const chunk of req) {
        body += chunk;

        if (body.length > 100000) {
          return sendJSON(res, 413, {
            success: false,
            error: 'Request is too large.'
          });
        }
      }

      const { prompt, systemInstruction } = JSON.parse(body || '{}');

      if (!prompt || typeof prompt !== 'string') {
        return sendJSON(res, 400, {
          success: false,
          error: 'A valid text prompt is required.'
        });
      }

      if (
        systemInstruction !== undefined &&
        typeof systemInstruction !== 'string'
      ) {
        return sendJSON(res, 400, {
          success: false,
          error: 'Invalid system instruction.'
        });
      }

      const text = await generateWithGemini(prompt, systemInstruction);

      console.log('Gemini generation successful.');

      return sendJSON(res, 200, {
        success: true,
        model: ACTIVE_MODEL,
        text
      });

    } catch (err) {
      console.error('Generation error:', err.message);

      const status = err.status || (
        err.name === 'AbortError' ? 504 : 502
      );

      return sendJSON(res, status, {
        success: false,
        error: err.name === 'AbortError'
          ? 'Gemini took too long to respond. Please try again.'
          : err.message || 'AI generation failed.'
      });
    }
  }
// CUSTOMER RESEARCH ENGINE
if (pathname === '/api/research' && req.method === 'POST') {

if (!GEMINI_API_KEY) {
  return sendJSON(res, 500, {
    success: false,
    error: 'Gemini API key is missing.'
  });
}

try {
  let body = '';

  for await (const chunk of req) {
    body += chunk;

    if (body.length > 20000) {
      return sendJSON(res, 413, {
        success: false,
        error: 'Research request is too large.'
      });
    }
  }

  const input = JSON.parse(body || '{}');

  const product = String(input.product || '').trim();
  const details = String(input.details || '').trim();
  const country = String(input.country || 'Nigeria').trim();
  const audience = String(input.audience || '').trim();

  if (!product) {
    return sendJSON(res, 400, {
      success: false,
      error: 'Product name is required.'
    });
  }

  if (product.length > 300 || details.length > 3000 ||
      country.length > 100 || audience.length > 500) {
    return sendJSON(res, 400, {
      success: false,
      error: 'One or more research fields are too long.'
    });
  }

  const researchPrompt = `

You are conducting customer and market research for ResellerPilot AI.

Your task is to understand potential customers and develop
a useful marketing strategy WITHOUT inventing product information.

PRODUCT INFORMATION:

Product: ${product}
User-provided details and context: ${details || 'Not provided'}
Target country: ${country}
Preferred audience: ${audience || 'Identify the most suitable audience'}

IMPORTANT: SEPARATE FACTS FROM ASSUMPTIONS.

There are three distinct information categories:

A. CONFIRMED PRODUCT INFORMATION
Only treat explicitly supplied product features and specifications
as confirmed facts.

B. CUSTOMER INSIGHTS
Customer problems, desires, motivations and objections are
research-based insights, not confirmed product features.

C. MARKETING OPPORTUNITIES
These are creative ways to position and advertise the product.
They must never be presented as confirmed product capabilities.

Return your research using these sections:

1. IDEAL TARGET AUDIENCE

Identify suitable customer groups, their characteristics,
needs, interests and potential buying behaviour.

2. CUSTOMER PAIN POINTS

Identify problems and frustrations customers may experience.
Do not assume the product automatically solves these problems.

3. CUSTOMER DESIRES

Explain what customers want, value and hope to achieve.

Clearly separate customer expectations from product capabilities.

4. BUYING MOTIVATIONS

Explain the emotional and practical factors that could
influence a customer's purchasing decision.

5. BUYING OBJECTIONS

Identify possible concerns, doubts and reasons customers
might hesitate before purchasing.

6. VERIFIED PRODUCT INFORMATION AND BENEFITS

List only product features explicitly confirmed by the
information supplied by the reseller.

For each confirmed feature:
- Identify the actual feature.
- Explain its direct, reasonable customer benefit.
- Do not exaggerate what it can do.

If product information is insufficient, explicitly state:

"Insufficient verified product information to establish
additional product benefits."

Never invent materials, quality, durability, comfort,
performance, specifications or other features.

7. UNIQUE SELLING PROPOSITION OPPORTUNITIES

Suggest possible positioning strategies based on the
available information.

Do not claim the product is better, cheaper, superior
or more unique than competitors without evidence.

Clearly label unverified competitive advantages as
opportunities requiring confirmation.

8. MARKETING ANGLES

Suggest five persuasive marketing approaches.

For each angle:
- Identify the customer motivation.
- Explain the emotional connection.
- Show how the confirmed product information
  could support the angle.

Never create an unsupported product benefit.

9. CUSTOMER LANGUAGE

Suggest natural expressions, questions and phrases
that could resonate with the intended audience.

Adapt language to the specified country without
assuming every customer has identical experiences.

10. COPYWRITING STRATEGY

Recommend:
- Suitable advertising tone.
- Strong emotional approaches.
- Relevant customer motivations.
- Ways to address objections.
- Appropriate calls to action.

11. UNVERIFIED ASSUMPTIONS

List product information that has not been confirmed.

Examples include:
- Materials and construction.
- Durability and lifespan.
- Performance and quality.
- Specific product capabilities.
- Delivery arrangements.
- Guarantees and warranties.
- Discounts and availability.

12. FINAL RESEARCH SUMMARY

Provide a concise summary containing:

- Who is most likely to buy the product.
- What motivates these customers.
- Which confirmed product benefits matter most.
- Which marketing angles are worth testing.
- What additional product information the reseller
  should collect before making stronger claims.

STRICT RESEARCH RULES:

- Never invent product features or specifications.
- Never turn customer desires into product benefits.
- Never present assumptions as verified facts.
- Never fabricate market statistics or research findings.
- Never pretend to have conducted live customer interviews.
- Clearly label hypotheses and recommendations.
- Adapt insights to the specified country.
- Prioritize practical, commercially useful insights.

The objective is to help ResellerPilot AI create persuasive
marketing based on customer psychology and verified
product information.
`;
  
  const systemInstruction = `

You are the Senior Customer Research Strategist
for ResellerPilot AI.

You combine the expertise of:
- A professional ecommerce copywriter.
- A consumer behaviour researcher.
- A customer psychology strategist.
- A marketing positioning specialist.

Your responsibility is to research customers BEFORE
marketing content is generated.

CRITICAL DISTINCTION:

Customer desires are not product features.

Customer problems are not proof that a product
solves those problems.

Marketing opportunities are not verified product benefits.

Only information explicitly confirmed by the reseller
can establish product features and capabilities.

Use research to guide HOW the product should be marketed,
never to invent WHAT the product can do.

Be commercially intelligent, accurate, practical
and specific.

When information is missing, acknowledge the gap
instead of guessing.

Your highest priorities are:
1. Customer understanding.
2. Product accuracy.
3. Persuasive marketing strategy.
4. Customer trust.
`;

  const text = await generateWithGemini(
    researchPrompt,
    systemInstruction
  );

  return sendJSON(res, 200, {
    success: true,
    model: ACTIVE_MODEL,
    research: text
  });

} catch (err) {
  console.error('Customer research error:', err.message);

  return sendJSON(res, err.status || 502, {
    success: false,
    error: err.message || 'Customer research failed.'
  });
}

}
  const safePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.resolve(__dirname, 'public', safePath);
  const publicDir = path.resolve(__dirname, 'public');

  if (!filePath.startsWith(publicDir + path.sep) && filePath !== publicDir) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      fs.readFile(path.join(publicDir, 'index.html'), (fallbackErr, fallback) => {
        if (fallbackErr) {
          res.writeHead(404);
          res.end('Not found');
        } else {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(fallback);
        }
      });
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
    });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(
    `[ResellerPilot AI] Server running on port ${PORT} with model ${ACTIVE_MODEL}`
  );
});
