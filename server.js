const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: "*" }));
app.use(express.json());

const TABELA_BASE = {
  PRO: 5.99,
  VIP: 19.90
};

// Armazenamento em memória (para produção real, use banco/webhook do gateway Pix)
const cobrancas = new Map();

function calcularValor(plano = "PRO", cupom = "") {
  const planoUpper = String(plano || "PRO").toUpperCase();
  const base = TABELA_BASE[planoUpper];
  if (!base) return null;

  const cupomLimpo = String(cupom || "").trim().toUpperCase();
  const desconto = cupomLimpo === "2027" ? 0.95 : 1;
  const valorFinal = Number((base * desconto).toFixed(2));

  return {
    plano: planoUpper,
    valor: valorFinal,
    valorCentavos: Math.round(valorFinal * 100),
    cupomAplicado: desconto < 1 ? "2027" : null
  };
}

function gerarCopiaEColaMock(txid, valor) {
  const valorStr = valor.toFixed(2);
  return `00020126580014BR.GOV.BCB.PIX0136${txid}520400005303986540${valorStr.length}${valorStr}5802BR5913SENSEMAX PIX6009SAO PAULO62070503***6304`;
}

// Healthcheck (Render)
app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "sensipixbanck" });
});

// Criar cobrança Pix (rota principal + alias /api/pix/criar)
async function handleCriarPix(req, res) {
  try {
    const { plano = "PRO", cupom = "", playerId = "anonimo", produto = "SenseMax Pro" } = req.body || {};
    const calc = calcularValor(plano, cupom);

    if (!calc) {
      return res.status(400).json({ ok: false, erro: "Plano inválido. Use PRO ou VIP." });
    }

    const txid = "SM" + crypto.randomBytes(6).toString("hex").toUpperCase();
    const copiaECola = gerarCopiaEColaMock(txid, calc.valor);

    const cobranca = {
      txid,
      produto,
      playerId: String(playerId || "anonimo"),
      plano: calc.plano,
      valor: calc.valor,
      valorCentavos: calc.valorCentavos,
      cupomAplicado: calc.cupomAplicado,
      status: "pending",
      pago: false,
      copiaECola,
      criadoEm: new Date().toISOString()
    };

    cobrancas.set(txid, cobranca);

    return res.status(201).json({
      ok: true,
      id: txid,
      txid,
      plano: cobranca.plano,
      valor: cobranca.valor,
      valorCentavos: cobranca.valorCentavos,
      cupomAplicado: cobranca.cupomAplicado,
      status: cobranca.status,
      pago: cobranca.pago,
      copiaECola,
      qr_code: copiaECola
    });
  } catch (err) {
    console.error("Erro ao criar Pix:", err);
    return res.status(500).json({ ok: false, erro: "Falha interna ao gerar Pix." });
  }
}

app.post("/criar-pix", handleCriarPix);
app.post("/api/pix/criar", handleCriarPix);

// Consultar status do Pix
function handleStatusPix(req, res) {
  const txid = String(req.params.txid || "").trim();
  const cobranca = cobrancas.get(txid);

  if (!cobranca) {
    return res.status(404).json({ ok: false, erro: "Cobrança não encontrada." });
  }

  return res.json({
    ok: true,
    txid: cobranca.txid,
    plano: cobranca.plano,
    valor: cobranca.valor,
    status: cobranca.status,
    pago: cobranca.pago
  });
}

app.get("/status-pix/:txid", handleStatusPix);
app.get("/api/pix/status/:txid", handleStatusPix);

// Webhook / confirmação manual protegida por token (configure PIX_WEBHOOK_TOKEN no Render)
app.post("/webhook/pix", (req, res) => {
  const tokenEsperado = process.env.PIX_WEBHOOK_TOKEN;
  const tokenRecebido = req.headers["x-webhook-token"];

  if (tokenEsperado && tokenRecebido !== tokenEsperado) {
    return res.status(401).json({ ok: false, erro: "Não autorizado." });
  }

  const { txid, status } = req.body || {};
  const cobranca = cobrancas.get(String(txid || "").trim());
  if (!cobranca) {
    return res.status(404).json({ ok: false, erro: "Cobrança não encontrada." });
  }

  const aprovado = status === "paid" || status === "approved" || status === true;
  cobranca.status = aprovado ? "approved" : "pending";
  cobranca.pago = aprovado;
  cobrancas.set(cobranca.txid, cobranca);

  return res.json({ ok: true, txid: cobranca.txid, status: cobranca.status, pago: cobranca.pago });
});

app.listen(PORT, () => {
  console.log(`SenseMax Pix backend rodando na porta ${PORT}`);
});
