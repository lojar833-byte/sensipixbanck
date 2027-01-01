const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: "*" }));
app.use(express.json());

const cobrancas = new Map();

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/pix/criar", (req, res) => {
  const { plano = "VIP", valor = 19.9, playerId = "anon" } = req.body || {};
  const valorNum = Number(valor);

  if (plano === "VIP" && Math.abs(valorNum - 19.9) > 0.01) {
    return res.status(400).json({ erro: "Valor inválido para o plano VIP." });
  }

  const txid = "SPM" + crypto.randomBytes(10).toString("hex").toUpperCase();
  // Substitui este payload pelo copia-e-cola real devolvido pelo teu provedor Pix (Mercado Pago / Efí / OpenPix)
  const copiaCola = `00020126580014BR.GOV.BCB.PIX0136${txid}520400005303986540519.905802BR5913SENSI PRO MAX6009SAO PAULO62070503***6304ABCD`;

  const registro = {
    txid,
    plano,
    valor: 19.9,
    playerId,
    status: "pendente",
    criadoEm: Date.now(),
  };
  cobrancas.set(txid, registro);

  return res.status(201).json({
    txid,
    status: registro.status,
    valor: registro.valor,
    copiaCola,
    pixCopiaECola: copiaCola,
  });
});

app.get("/api/pix/status", (req, res) => {
  const txid = String(req.query.txid || "").trim();
  if (!txid) {
    return res.status(400).json({ erro: "txid obrigatório." });
  }
  const cobranca = cobrancas.get(txid);
  if (!cobranca) {
    return res.status(404).json({ erro: "Cobrança não encontrada." });
  }
  return res.json({
    txid: cobranca.txid,
    status: cobranca.status,
    plano: cobranca.plano,
    valor: cobranca.valor,
  });
});

app.post("/api/pix/webhook", (req, res) => {
  // Em produção: valida assinatura/segredo do provedor e confirma o pagamento na API antes de aprovar
  const { txid, status } = req.body || {};
  const cobranca = cobrancas.get(txid);
  if (!cobranca) {
    return res.status(404).json({ erro: "Cobrança não encontrada." });
  }
  if (status === "pago" || status === "approved" || status === "paid") {
    cobranca.status = "pago";
    cobrancas.set(txid, cobranca);
  }
  return res.json({ ok: true, txid, status: cobranca.status });
});

app.listen(PORT, () => {
  console.log(`Servidor ativo na porta ${PORT}`);
});

