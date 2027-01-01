import express from "express";
import crypto from "crypto";

const app = express();
app.use(express.json());

const cobrancas = new Map();
const TABELA_PLANOS = { PRO: 9.9, VIP: 19.9 };

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/api/pix/criar", (req, res) => {
  const { plano, email } = req.body || {};
  const valorExato = TABELA_PLANOS[plano];
  if (!valorExato) return res.status(400).json({ error: "Plano inválido" });

  const txid = "SPM" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const copiaCola = `PIX_PENDENTE_${txid}_VALOR_${valorExato.toFixed(2)}`;

  cobrancas.set(txid, {
    plano,
    email: email || "",
    valor: valorExato,
    status: "PENDING",
    valorPago: 0
  });

  return res.json({ txid, valor: valorExato, copiaCola });
});

app.get("/api/pix/status", (req, res) => {
  const txid = String(req.query.txid || "");
  const item = cobrancas.get(txid);
  if (!item) return res.status(404).json({ error: "Não encontrado" });
  return res.json({
    status: item.status,
    valorPago: item.valorPago,
    valorEsperado: item.valor
  });
});

app.post("/api/pix/webhook", (req, res) => {
  const { txid, valorPago, status } = req.body || {};
  const item = cobrancas.get(txid);
  if (!item) return res.status(404).json({ error: "Cobrança inexistente" });

  const pago = Number(valorPago || 0);
  if (status === "PAID" && Math.abs(pago - item.valor) < 0.01) {
    item.status = "PAID";
    item.valorPago = pago;
  }
  return res.json({ ok: true });
});

app.listen(process.env.PORT || 3000);
