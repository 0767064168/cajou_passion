/**
 * ============================================================================
 * CAJOU PASSION — Serveur Optionnel pour l'API Wave Business Checkout v1
 * ============================================================================
 * Zero dépendance externe : utilise uniquement les modules natifs Node.js 24.
 *
 * Fonctionnalités :
 *  - Sert le site statique (index.html, css/, js/, assets/)
 *  - POST /api/wave/checkout   : crée une session Wave Business Checkout
 *  - POST /api/wave/webhook    : vérifie la signature HMAC-SHA256 Wave-Signature
 *  - GET  /api/health          : état du serveur & configuration Wave
 *
 * Lancement :
 *  1. Copiez server/.env.example vers server/.env et collez votre WAVE_API_KEY
 *  2. Lancez : node server/wave-checkout.js (ou npm start)
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT_DIR = path.resolve(__dirname, "..");
const ENV_PATH = path.join(__dirname, ".env");

// Chargement simple de server/.env sans dépendance dotenv
if (fs.existsSync(ENV_PATH)) {
  const lines = fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const PORT = Number(process.env.PORT || 3000);
const WAVE_API_KEY = process.env.WAVE_API_KEY || "";
const WAVE_WEBHOOK_SECRET = process.env.WAVE_WEBHOOK_SECRET || "";
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const CURRENCY = process.env.WAVE_CURRENCY || "XOF";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function verifyWaveSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;
  // Format Wave-Signature : "t=<timestamp>,v1=<hmac>"
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k?.trim(), v?.trim()];
    })
  );
  if (!parts.t || !parts.v1) return false;
  const payload = `${parts.t}${rawBody}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
  } catch {
    return false;
  }
}

async function handleWaveCheckout(req, res) {
  if (!WAVE_API_KEY) {
    return sendJson(res, 503, {
      error: "WAVE_API_KEY non configurée dans server/.env"
    });
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return sendJson(res, 400, { error: "JSON invalide" });
  }

  const order = body?.order;
  const clientRef = String(order?.ref || "").trim();
  let amount = Math.round(Number(order?.total) || 0);

  if (!clientRef) {
    return sendJson(res, 400, { error: "Référence de commande manquante" });
  }

  // Si Supabase service_role est configuré côté serveur, lit le montant réel en base
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const dbRes = await fetch(
        `${SUPABASE_URL}/rest/v1/orders?order_ref=eq.${encodeURIComponent(clientRef)}&select=total,payment_status`,
        {
          headers: {
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
          }
        }
      );
      if (dbRes.ok) {
        const rows = await dbRes.json();
        if (!Array.isArray(rows) || rows.length === 0) {
          return sendJson(res, 404, { error: "Commande introuvable en base" });
        }
        amount = Math.round(Number(rows[0].total) || 0);
      }
    } catch (err) {
      console.error("Erreur lecture commande Supabase:", err);
      return sendJson(res, 502, { error: "Vérification du montant impossible" });
    }
  }

  if (amount <= 0) {
    return sendJson(res, 400, { error: "Montant de commande invalide" });
  }

  const wavePayload = {
    amount: String(amount),
    currency: CURRENCY,
    client_reference: clientRef,
    success_url: `${PUBLIC_BASE_URL}/?paiement=succes&ref=${encodeURIComponent(clientRef)}`,
    error_url: `${PUBLIC_BASE_URL}/?paiement=erreur&ref=${encodeURIComponent(clientRef)}`
  };

  try {
    const response = await fetch("https://api.wave.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WAVE_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(wavePayload)
    });

    const data = await response.json();
    if (!response.ok) {
      return sendJson(res, response.status, {
        error: "Erreur API Wave Business",
        details: data
      });
    }

    return sendJson(res, 200, {
      id: data.id,
      wave_launch_url: data.wave_launch_url,
      payment_status: data.payment_status,
      client_reference: clientRef
    });
  } catch (err) {
    console.error("Wave API error:", err);
    return sendJson(res, 502, { error: "Impossible de contacter api.wave.com" });
  }
}

async function markOrderPaidInSupabase(clientRef, txRef) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !clientRef) return;
  try {
    await fetch(
      `${SUPABASE_URL}/rest/v1/orders?order_ref=eq.${encodeURIComponent(clientRef)}`,
      {
        method: "PATCH",
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          payment_status: "paye",
          wave_tx_ref: String(txRef || "").slice(0, 80)
        })
      }
    );
  } catch (err) {
    console.error("[Wave Webhook] Erreur mise à jour Supabase:", err);
  }
}

async function handleWaveWebhook(req, res) {
  if (!WAVE_WEBHOOK_SECRET) {
    return sendJson(res, 503, { error: "WAVE_WEBHOOK_SECRET non configuré sur le serveur" });
  }

  const raw = await readBody(req);
  const sig = req.headers["wave-signature"];

  if (!verifyWaveSignature(raw, sig, WAVE_WEBHOOK_SECRET)) {
    return sendJson(res, 401, { error: "Signature Wave invalide" });
  }

  try {
    const event = JSON.parse(raw);
    const ref = event.data?.client_reference;
    const status = event.data?.payment_status;
    console.log("[Wave Webhook]", event.type, ref, status);
    if (status === "succeeded" || event.type === "checkout.session.completed") {
      await markOrderPaidInSupabase(ref, event.data?.transaction_id || event.data?.id || "");
    }
  } catch {
    return sendJson(res, 400, { error: "Payload webhook invalide" });
  }

  return sendJson(res, 200, { received: true });
}

function serveStatic(req, res, pathname) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(cleanPath);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    return res.end("Bad Request");
  }
  const resolved = path.resolve(ROOT_DIR, "." + decodedPath);

  // Protection contre path traversal
  if (!resolved.startsWith(ROOT_DIR)) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end("Forbidden");
  }

  // Interdire l'accès direct aux dossiers server/, supabase/ et fichiers cachés
  if (
    resolved.includes(path.join(ROOT_DIR, "server")) ||
    resolved.includes(path.join(ROOT_DIR, "supabase")) ||
    path.basename(resolved).startsWith(".")
  ) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end("Forbidden");
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      const notFoundPath = path.join(ROOT_DIR, "404.html");
      if (fs.existsSync(notFoundPath)) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", ...SECURITY_HEADERS });
        return fs.createReadStream(notFoundPath).pipe(res);
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
      return res.end("Fichier introuvable");
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      ...SECURITY_HEADERS
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    return sendJson(res, 200, {
      status: "ok",
      waveApiConfigured: Boolean(WAVE_API_KEY),
      currency: CURRENCY
    });
  }
  if (req.method === "POST" && url.pathname === "/api/wave/checkout") {
    return handleWaveCheckout(req, res);
  }
  if (req.method === "POST" && url.pathname === "/api/wave/webhook") {
    return handleWaveWebhook(req, res);
  }
  if (req.method === "GET" || req.method === "HEAD") {
    return serveStatic(req, res, url.pathname);
  }

  res.writeHead(405);
  res.end("Method Not Allowed");
});

server.listen(PORT, () => {
  console.log(`\n🥜 Cajou Passion prêt sur http://localhost:${PORT}`);
  console.log(`   API Wave Business : ${WAVE_API_KEY ? "CONFIGURÉE ✓" : "non configurée (mode lien marchand actif)"}\n`);
});
