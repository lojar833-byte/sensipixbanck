const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || "";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

app.use(cors({ origin: ALLOWED_ORIGIN }));
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf.toString("utf8");
  }
}));

const orders = new Map();

const PRO_PRESET = {
  t: "PAGO",
  n: "Profissional",
  d: "Liberado após confirmação Pix.",
  dpi: 680,
  fire: 45,
  v: { geral: 188, red: 182, s2: 172, s4: 162, awm: 128, prec: 91 }
};

function verifySignature(rawBody, signatureHex) {
  if (!WEBHOOK_SECRET || !signatureHex) return false;
  const expected = crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signatureHex).trim(), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "sensipixbank" });
});

app.post("/api/pix/create", (req, res) => {
  const amount = Number(req.body?.amount || 5.9);
  const txid = "SENSI" + crypto.randomUUID().replace(/-/g, "").slice(0, 18).toUpperCase();
  orders.set(txid, { status: "pending", amount, createdAt: Date.now() });
  res.json({ txid, amount, status: "pending" });
});

app.post("/api/pix/webhook", (req, res) => {
  const sig = req.headers["x-webhook-signature"];
  if (!verifySignature(req.rawBody || "", sig)) {
    return res.status(401).json({ error: "assinatura invalida" });
  }
  const { txid, status } = req.body || {};
  if (!txid) return res.status(400).json({ error: "txid obrigatorio" });

  if (status === "PAID" || status === "approved") {
    orders.set(txid, { status: "paid", paidAt: Date.now() });
  }
  res.json({ ok: true });
});

app.get("/api/vip/status", (req, res) => {
  const txid = String(req.query.txid || "").trim();
  const order = orders.get(txid);
  if (!order || order.status !== "paid") {
    return res.json({ paid: false });
  }
  res.json({ paid: true, proPreset: PRO_PRESET });
});

app.listen(PORT, () => {
  console.log(`SensoMax Pix backend rodando na porta ${PORT}`);
});
