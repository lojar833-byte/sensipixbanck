const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: "*" }));
app.use(express.json());

const TABELA_BASE = {
  PRO: 3.99,
  VIP: 19.9
};

const cobrancas = new Map();

function calcularValor(plano, cupom) {
  const base = TABELA_BASE[plano];
  if (!base) return null;
  const cupomLimpo = String(cupom || "").trim().toUpperCase();
  const desconto = cupomLimpo === "2027" ? 0.95 : 1;
  return {
    valor: Number((base * desconto).toFixed(2)),
    cupomAplicado: desconto < 1 ? "2027" : null
  };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/pix/criar", (req, res) => {
  const { plano = "VIP", cupom = "", playerId = "anon" } = req.body || {};
  const planoUpper = String(plano).toUpperCase();
  const calc = calcularValor(planoUpper, cupom);

  if (!calc) {
    return res.status(400).json({ erro: "Plano inválido. Use PRO ou VIP." });
  }

  const txid = "SPM" + crypto.randomBytes(10).toString("hex").toUpperCase();
  // Em produção: troque pelo payload EMV/copia-e-cola retornado pelo provedor Pix (Mercado Pago / Efí / OpenPix)
  const copiaCola = `00020126580014BR.GOV.BCB.PIX0136${txid}520400005303986540${calc.valor.toFixed(2).length}${calc.valor.toFixed(2)}5802BR5913SENSI PRO MAX6009SAO PAULO62070503***6304ABCD`;

  const registro = {
    txid,
    plano: planoUpper,
    valor: calc.valor,
    cupom: calc.cupomAplicado,
    playerId,
    status: "pendente",
    criadoEm: Date.now()
  };

  cobrancas.set(txid, registro);

  return res.status(201).json({
    txid,
    plano: registro.plano,
    valor: registro.valor,
    cupom: registro.cupom,
    status: registro.status,
    copiaCola,
    pixCopiaECola: copiaCola
  });
});

app.get("/api/pix/status", (req, res) => {
  const txid = String(req.query.txid || "").trim();
  if (!txid) {
    return res.status(400).json({ erro: "txid obrigatório." });
  }
  const item = cobrancas.get(txid);
  if (!item) {
    return res.status(404).json({ erro: "Cobrança não encontrada." });
  }
  return res.json({
    txid: item.txid,
    plano: item.plano,
    valor: item.valor,
    cupom: item.cupom,
    status: item.status
  });
});

app.post("/api/pix/webhook", (req, res) => {
  // Em produção: valide assinatura/segredo do provedor e confirme o pagamento na API antes de aprovar
  const { txid, status } = req.body || {};
  const item = cobrancas.get(txid);
  if (!item) {
    return res.status(404).json({ erro: "Cobrança não encontrada." });
  }
  if (["pago", "approved", "paid"].includes(String(status || "").toLowerCase())) {
    item.status = "pago";
    cobrancas.set(txid, item);
  }
  return res.json({ ok: true, txid: item.txid, status: item.status });
});

app.listen(PORT, () => {
  console.log(`Servidor ativo na porta ${PORT}`);
});
