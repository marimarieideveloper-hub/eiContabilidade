import { auth } from "./firebase-config.js";
import { db } from "./firebase-db.js";
import { chamar } from "./firebase-funcoes.js";
import { PAGAMENTOS_ACTIVOS } from "./pagamentos-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const aviso = $("aviso");
const listaPlanos = $("lista-planos");
const form = $("form-pagamento");
const erroForm = $("erro-form");
const btnPagar = $("btn-pagar");
const estado = $("estado");

// Preços apresentados quando os pagamentos automáticos estão desligados.
// A cobrança usa SEMPRE o preço do backend: o site só envia o identificador do plano.
const PLANOS_VISUAIS = [
    { id: "mensal", nome: "Mensal", valorMzn: 99, dias: 30 },
    { id: "semestral", nome: "Semestral", valorMzn: 499, dias: 180 }
];

const NOMES_METODO = { MPESA: "M-Pesa", EMOLA: "e-Mola" };
const DICAS = {
    MPESA: "M-Pesa: números que começam por 84 ou 85.",
    EMOLA: "e-Mola: números que começam por 86, 87 ou 88."
};

let planos = [];
let planoEscolhido = null;
let utilizador = null;
let cancelarEscuta = null;
let pagamentoActual = null;
let bloqueioVerificar = false;

function texto(el, valor) { el.textContent = valor; }

function formatarData(ms) {
    return new Date(ms).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// ---------- Planos ----------

function desenharPlanos() {
    document.querySelectorAll(".selecionar-plano").forEach((botao) => {
        if (botao.dataset.listener === "true") return;
        botao.dataset.listener = "true";
        botao.addEventListener("click", () => escolherPlano(botao.dataset.planoId));
    });
}

function escolherPlano(id) {
    planoEscolhido = id;
    desenharPlanos();
    atualizarBotao();
    if (!PAGAMENTOS_ACTIVOS) {
        form.style.display = "none";
        texto(aviso, `O plano ${planos.find((p) => p.id === id)?.nome || ""} foi seleccionado. Os pagamentos ainda não estão disponíveis. Em breve poderás subscrever aqui.`);
        aviso.className = "aviso info";
        return;
    }

    aviso.textContent = "";
    aviso.className = "aviso";
    form.style.display = utilizador ? "block" : "none";
}

function planoSelecionado() { return planos.find((p) => p.id === planoEscolhido) || null; }

function atualizarBotao() {
    const p = planoSelecionado();
    texto(btnPagar, p ? `Pagar ${p.valorMzn} MT` : "Pagar");
}

// ---------- Formulário ----------

function metodoEscolhido() { return form.querySelector('input[name="metodo"]:checked').value; }

function normalizarTelefone(t) {
    let n = String(t || "").replace(/[\s().-]/g, "");
    if (n.startsWith("+258")) n = n.slice(4);
    else if (n.startsWith("00258")) n = n.slice(5);
    else if (n.length === 12 && n.startsWith("258")) n = n.slice(3);
    return /^\d{9}$/.test(n) ? n : null;
}

// Validação só para ajudar o aluno; o backend valida tudo outra vez.
function validarLocal(metodo, tel) {
    if (!tel) return "Escreve um número com 9 dígitos.";
    const prefixos = metodo === "MPESA" ? ["84", "85"] : ["86", "87", "88"];
    if (!prefixos.includes(tel.slice(0, 2))) return DICAS[metodo];
    return null;
}

$("telefone").addEventListener("input", () => { erroForm.className = "mensagem"; });

form.querySelectorAll('input[name="metodo"]').forEach((r) => {
    r.addEventListener("change", () => { texto($("dica-telefone"), DICAS[metodoEscolhido()]); });
});

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    erroForm.className = "mensagem";
    if (!PAGAMENTOS_ACTIVOS || !utilizador) return;
    if (!planoSelecionado()) { mostrarErroForm("Escolhe um plano."); return; }

    const metodo = metodoEscolhido();
    const telefone = normalizarTelefone($("telefone").value);
    const problema = validarLocal(metodo, telefone);
    if (problema) { mostrarErroForm(problema); return; }

    btnPagar.disabled = true;
    texto(btnPagar, "A enviar...");

    try {
        // Só estes três campos seguem para o backend.
        const r = await chamar("criarPagamento")({ planoId: planoEscolhido, metodo, telefone });
        acompanhar(r.data.pagamentoId, r.data);
    } catch (erro) {
        const id = erro && erro.details && erro.details.pagamentoId;
        if (id) { acompanhar(id, null); return; }          // já havia um pagamento em curso: retoma-o
        mostrarErroForm(mensagemDeErro(erro));
        btnPagar.disabled = false;
        atualizarBotao();
    }
});

function mostrarErroForm(msg) {
    texto(erroForm, msg);
    erroForm.className = "mensagem erro";
}

function mensagemDeErro(erro) {
    const codigo = erro && erro.code;
    if (codigo === "functions/not-found" || codigo === "functions/unavailable" || codigo === "functions/internal") {
        return "Os pagamentos estão temporariamente indisponíveis. Tenta novamente mais tarde.";
    }
    if (codigo === "functions/unauthenticated") return "Inicia sessão para continuar.";
    return (erro && erro.message) || "Não foi possível iniciar o pagamento. Tenta novamente.";
}

// ---------- Acompanhar o pagamento (sem consultar a Pagar a partir do navegador) ----------

function acompanhar(pagamentoId, inicial) {
    pagamentoActual = pagamentoId;
    form.style.display = "none";
    listaPlanos.style.display = "none";
    estado.style.display = "block";
    if (inicial) mostrarEstado(inicial.estado, inicial.mensagem, null);
    else mostrarEstado("PENDING", null, null);

    if (cancelarEscuta) cancelarEscuta();
    cancelarEscuta = onSnapshot(doc(db, "pagamentos", pagamentoId), (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const exp = d.expiraEmResultante && d.expiraEmResultante.toMillis ? d.expiraEmResultante.toMillis() : null;
        mostrarEstado(d.estado, d.mensagemSegura, exp);
    }, () => {
        mostrarEstado("PENDING", "Não conseguimos atualizar o estado automaticamente. Usa “Verificar agora”.", null);
    });
}

function botoes({ verificar = false, novamente = false, sucesso = false }) {
    $("btn-verificar").style.display = verificar ? "inline-block" : "none";
    $("btn-novamente").style.display = novamente ? "inline-block" : "none";
    $("link-temas").style.display = sucesso ? "inline-block" : "none";
    $("link-historico").style.display = sucesso ? "inline-block" : "none";
}

function mostrarEstado(est, mensagem, expiraMs) {
    const caixa = estado;
    const metodo = NOMES_METODO[metodoEscolhido()] || "M-Pesa/e-Mola";

    if (est === "PAID") {
        caixa.className = "estado sucesso";
        texto($("estado-titulo"), "Pagamento confirmado!");
        texto($("estado-texto"), expiraMs
            ? `A tua subscrição está ativa até ${formatarData(expiraMs)}.`
            : "A tua subscrição está ativa.");
        botoes({ sucesso: true });
        if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    } else if (est === "FAILED" || est === "CANCELLED" || est === "REJEITADO") {
        caixa.className = "estado erro";
        texto($("estado-titulo"), "O pagamento não foi concluído");
        texto($("estado-texto"), mensagem || "Não foi cobrado nenhum valor. Podes tentar novamente.");
        botoes({ novamente: true });
        if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    } else if (est === "RECONCILIATION_REQUIRED") {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Estamos a confirmar o teu pagamento");
        texto($("estado-texto"), "Não repitas o pagamento. Podes sair desta página: o resultado aparece no teu histórico.");
        botoes({ verificar: true });
    } else if (est === "REFUNDED") {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Pagamento devolvido");
        texto($("estado-texto"), mensagem || "Este pagamento foi devolvido.");
        botoes({ novamente: true });
    } else {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Confirma no teu telemóvel");
        texto($("estado-texto"), mensagem
            || `Vai aparecer um pedido do ${metodo} no teu telemóvel. Introduz o PIN para concluir. Esta página atualiza sozinha.`);
        botoes({ verificar: true });
    }
}

$("btn-verificar").addEventListener("click", async () => {
    if (!pagamentoActual || bloqueioVerificar) return;
    bloqueioVerificar = true;
    const btn = $("btn-verificar");
    btn.disabled = true;
    try {
        await chamar("verificarPagamento")({ pagamentoId: pagamentoActual });
    } catch (e) { /* o estado real chega pelo Firestore */ }
    setTimeout(() => { bloqueioVerificar = false; btn.disabled = false; }, 15000);   // no máx. 1 consulta / 15 s
});

$("btn-novamente").addEventListener("click", () => {
    if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    pagamentoActual = null;
    estado.style.display = "none";
    listaPlanos.style.display = "grid";
    form.style.display = "block";
    btnPagar.disabled = false;
    atualizarBotao();
});

// ---------- Arranque ----------

async function carregarPlanos() {
    if (!PAGAMENTOS_ACTIVOS) { planos = PLANOS_VISUAIS; return; }
    try {
        const r = await chamar("listarPlanos")();
        planos = Array.isArray(r.data) ? r.data : [];
    } catch (e) {
        planos = [];
        texto(aviso, "Não foi possível carregar os planos. Tenta novamente mais tarde.");
        aviso.className = "aviso erro";
    }
}

async function iniciar() {
    const avisoPagamentos = document.querySelector(".pagamentos-aviso");
    const respostaPagamentoFaq = $("faq-pagamento-resposta");
    if (PAGAMENTOS_ACTIVOS) {
        if (avisoPagamentos) avisoPagamentos.textContent = "Seleciona o plano pretendido para consultar as opções de pagamento disponíveis.";
        if (respostaPagamentoFaq) respostaPagamentoFaq.textContent = "Podes iniciar a subscrição nesta página e escolher M-Pesa ou e-Mola como meio de pagamento.";
    } else {
        if (avisoPagamentos) avisoPagamentos.textContent = "Os pagamentos automáticos ainda não estão disponíveis neste momento. Em breve poderás ativar a tua subscrição diretamente aqui.";
        if (respostaPagamentoFaq) respostaPagamentoFaq.textContent = "Os meios de pagamento previstos são M-Pesa e e-Mola. Os pagamentos automáticos ainda não estão disponíveis neste momento; a ativação será anunciada nesta página.";
    }
    if (!PAGAMENTOS_ACTIVOS) {
        texto(aviso, "Os pagamentos ainda não estão disponíveis. Em breve poderás subscrever aqui.");
        aviso.className = "aviso info";
    }
    await carregarPlanos();
    desenharPlanos();

    if (!PAGAMENTOS_ACTIVOS) {
        form.style.display = "none";
        btnPagar.disabled = true;
        texto(btnPagar, "Pagamentos em breve");
        return;
    }

    onAuthStateChanged(auth, (user) => {
        utilizador = user;
        if (!user) {
            texto(aviso, "Para subscrever, inicia sessão ou cria a tua conta.");
            aviso.className = "aviso info";
            aviso.appendChild(document.createTextNode(" "));
            const a = document.createElement("a");
            a.href = "Cadastro/login.html";
            a.textContent = "Entrar";
            aviso.appendChild(a);
            form.style.display = "none";
        } else {
            aviso.className = "aviso";
            aviso.textContent = "";
            form.style.display = planoEscolhido ? "block" : "none";
        }
    });
}

iniciar();



