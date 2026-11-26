/**
 * TestPilot demo app - a tiny storefront that reads the experiment flag
 * through the official Flagsmith Node SDK and records exposures/conversions.
 *
 *   FLAGSMITH_ENVIRONMENT_KEY=xxx node server.mjs     (default port 3000)
 *
 * In simulator mode (no key) it falls back to a local stub so the page
 * still renders, clearly labelled as offline.
 *
 * This is the app the generated snippets instrument: identify ->
 * getExperimentFlag (exposure) -> trackEvent (conversion) -> flush.
 */
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 3000);
const FLAG = process.env.TESTPILOT_FLAG ?? "checkout_cta_test";
const EVENT = process.env.TESTPILOT_EVENT ?? "purchase_completed";
const ENV_KEY = process.env.FLAGSMITH_ENVIRONMENT_KEY ?? "";
const API_URL = process.env.FLAGSMITH_API_URL ?? "";

let flagsmith = null;
let offline = true;

if (ENV_KEY) {
  try {
    const { Flagsmith } = await import("@flagsmith/nodejs");
    flagsmith = new Flagsmith({
      environmentKey: ENV_KEY,
      enableEvents: true,
      ...(API_URL ? { apiUrl: API_URL.endsWith("/") ? API_URL : `${API_URL}/` } : {}),
      eventProcessorConfig: {
        ...(API_URL ? { eventsApiUrl: API_URL.endsWith("/") ? API_URL : `${API_URL}/` } : {}),
        flushInterval: 1000,
      },
    });
    offline = false;
    console.log(`[demo-app] Flagsmith connected, flag="${FLAG}" event="${EVENT}"`);
  } catch (err) {
    console.warn(`[demo-app] SDK unavailable (${err.message}) - running offline stub`);
  }
} else {
  console.log("[demo-app] no FLAGSMITH_ENVIRONMENT_KEY - offline stub mode");
}

/** Offline stub: deterministic bucket by identity so the page still splits. */
function stubValue(identifier) {
  let h = 2166136261;
  for (let i = 0; i < identifier.length; i++) {
    h ^= identifier.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100 < 50 ? "green" : "orange";
}

async function evaluateFlag(identifier) {
  if (flagsmith) {
    try {
      const flag = await flagsmith.getExperimentFlag(FLAG, identifier);
      return { value: String(flag.value), offline: false };
    } catch (err) {
      console.warn(`[demo-app] flag evaluation failed: ${err.message}`);
    }
  }
  return { value: stubValue(identifier), offline: true };
}

async function track(identifier) {
  if (flagsmith) {
    try {
      flagsmith.trackEvent(EVENT, { identifier, value: 1 });
      return { tracked: true, offline: false };
    } catch (err) {
      console.warn(`[demo-app] track failed: ${err.message}`);
    }
  }
  return { tracked: true, offline: true };
}

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TestPilot Store · live flag demo</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #08090c;
    background-image: radial-gradient(700px 400px at 20% -10%, rgba(53,240,138,.12), transparent 60%),
                      radial-gradient(700px 400px at 90% 10%, rgba(139,124,255,.12), transparent 60%);
    font-family: Inter, system-ui, sans-serif; color: #eef1f6; padding: 24px;
  }
  .card {
    width: min(460px, 100%); background: rgba(255,255,255,.04);
    border: 1px solid rgba(255,255,255,.1); border-radius: 20px; padding: 28px;
    backdrop-filter: blur(14px);
  }
  .tag { font: 600 11px/1 ui-monospace, monospace; letter-spacing: .18em; text-transform: uppercase; color: #35f08a; }
  h1 { font-size: 24px; margin: 10px 0 6px; letter-spacing: -.02em; }
  p  { color: #98a1b0; font-size: 14px; line-height: 1.6; margin: 0 0 18px; }
  .price { font-size: 40px; font-weight: 700; margin: 4px 0 20px; }
  .price span { font-size: 16px; color: #98a1b0; font-weight: 500; }
  button {
    width: 100%; padding: 15px; border: 0; border-radius: 14px; cursor: pointer;
    font-size: 16px; font-weight: 700; transition: filter .15s, transform .1s;
  }
  button:hover { filter: brightness(1.1); } button:active { transform: scale(.98); }
  .meta { margin-top: 16px; font: 12px/1.7 ui-monospace, monospace; color: #6b7484; word-break: break-all; }
  .meta b { color: #eef1f6; }
  .pill { display: inline-block; padding: 3px 9px; border-radius: 999px; font-weight: 700; }
  #toast {
    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%) translateY(80px);
    background: #101319; border: 1px solid rgba(53,240,138,.4); color: #35f08a;
    padding: 12px 20px; border-radius: 12px; font-size: 14px; opacity: 0;
    transition: all .3s cubic-bezier(.2,.9,.3,1.2); box-shadow: 0 12px 40px rgba(0,0,0,.5);
  }
  #toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
</style>
</head>
<body>
<div class="card">
  <div class="tag">TestPilot · live flag</div>
  <h1>Wireless Headphones Pro</h1>
  <p>The checkout button below is rendered from the <b id="flagName">flag</b> evaluated for <i>your</i> identity. The colour you see is the variation TestPilot assigned you.</p>
  <div class="price">$149 <span>/ today only</span></div>
  <button id="cta">…</button>
  <div class="meta">
    identity: <b id="identity"></b><br/>
    flag value: <b id="value"></b>
    <span class="pill" id="mode"></span><br/>
    exposure recorded via <b>getExperimentFlag</b> · conversion via <b>${EVENT}</b>
  </div>
</div>
<div id="toast"></div>
<script>
  const identity = 'web_' + Math.random().toString(36).slice(2, 10);
  document.getElementById('identity').textContent = identity;
  document.getElementById('flagName').textContent = ${JSON.stringify(FLAG)};

  fetch('/state?identity=' + encodeURIComponent(identity))
    .then(r => r.json())
    .then(({ value, offline }) => {
      document.getElementById('value').textContent = value;
      const mode = document.getElementById('mode');
      mode.textContent = offline ? ' offline stub ' : ' flagsmith live ';
      mode.style.background = offline ? 'rgba(255,197,61,.15)' : 'rgba(53,240,138,.15)';
      mode.style.color = offline ? '#ffc53d' : '#35f08a';

      const cta = document.getElementById('cta');
      cta.textContent = value === 'green' ? 'Buy now - green offer' : 'Add to cart';
      cta.style.background = value === 'green' ? '#35f08a' : '#ff6b4a';
      cta.style.color = '#08090c';
      cta.onclick = () => fetch('/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity }),
      }).then(r => r.json()).then(() => toast('Conversion recorded: ${EVENT} ✓'));
    });

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2600);
  }
</script>
</body>
</html>`;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === "/state") {
    const identity = url.searchParams.get("identity") || "anonymous";
    const result = await evaluateFlag(identity);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
    return;
  }

  if (url.pathname === "/convert" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { identity } = JSON.parse(body || "{}");
      const result = await track(identity || "anonymous");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result));
    } catch {
      res.writeHead(400).end("{}");
    }
    return;
  }

  if (url.pathname === "/flush" && flagsmith) {
    await flagsmith.flushEvents().catch(() => {});
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"flushed":true}');
    return;
  }

  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(PAGE);
}).listen(PORT, () => {
  console.log(`[demo-app] store running → http://localhost:${PORT}`);
});

process.on("SIGINT", async () => {
  if (flagsmith) await flagsmith.close(2000).catch(() => {});
  process.exit(0);
});
