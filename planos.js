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

// SÃ³ para mostrar os planos enquanto os pagamentos estÃ£o desligados.
// A cobranÃ§a usa SEMPRE o preÃ§o do backend: o site sÃ³ envia o identificador do plano.
const PLANOS_VISUAIS = [
    { id: "mensal", nome: "Mensal", valorMzn: 99, dias: 30 },
    { id: "semestral", nome: "Semestral", valorMzn: 499, dias: 180 }
];

const NOMES_METODO = { MPESA: "M-Pesa", EMOLA: "e-Mola" };
const DICAS = {
    MPESA: "M-Pesa: nÃºmeros que comeÃ§am por 84 ou 85.",
    EMOLA: "e-Mola: nÃºmeros que comeÃ§am por 86, 87 ou 88."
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
    listaPlanos.textContent = "";

    const mensal = planos.find((p) => p.id === "mensal");
    const semestral = planos.find((p) => p.id === "semestral");

    for (const p of planos) {
        const cartao = document.createElement("button");
        cartao.type = "button";
        cartao.className = "plano" + (planoEscolhido === p.id ? " escolhido" : "");
        cartao.dataset.id = p.id;
        cartao.disabled = false;

        const nome = document.createElement("span");
        nome.className = "plano-nome";
        nome.textContent = p.nome;

        const preco = document.createElement("span");
        preco.className = "plano-preco";
        preco.textContent = p.valorMzn.toLocaleString("pt-MZ") + " MT";

        const dur = document.createElement("span");
        dur.className = "plano-duracao";
        dur.textContent = p.id === "semestral" ? "6 meses de acesso" : "30 dias de acesso";

        cartao.append(nome, preco, dur);

        if (p.id === "semestral" && mensal && semestral) {
            const equivalente = document.createElement("span");
            equivalente.className = "plano-equivalente";
            equivalente.textContent = (p.valorMzn / 6).toFixed(2).replace(".", ",") + " MT por mês";

            const economia = mensal.valorMzn * 6 - p.valorMzn;
            const poupanca = document.createElement("span");
            poupanca.className = "plano-poupanca";
            poupanca.textContent = economia > 0
                ? `Poupa ${economia} MT (cerca de ${Math.round(economia / (mensal.valorMzn * 6) * 100)}%)`
                : "Pagamento único por 6 meses";

            const destaque = document.createElement("span");
            destaque.className = "plano-destaque";
            destaque.textContent = "Mais económico";

            cartao.append(destaque, equivalente, poupanca);
        }

        if (p.id === "mensal" || p.id === "semestral") {
            const subtitulo = document.createElement("span");
            subtitulo.className = "plano-descricao";
            subtitulo.textContent = "Para aprofundar os teus estudos de Contabilidade.";
            cartao.appendChild(subtitulo);

            const beneficios = [
                "Resoluções completas de todos os exercícios Premium.",
                "Livro Razão, Balancete e Balanço completos.",
                "Explicações detalhadas dos procedimentos.",
                "Exercícios de preparação para testes.",
                "Resoluções e explicações dos testes.",
                "Fichas teóricas exclusivas.",
                "Novos conteúdos enquanto a subscrição estiver activa."
            ];

            const lista = document.createElement("span");
            lista.className = "plano-beneficios";

            for (const beneficio of beneficios) {
                const item = document.createElement("span");
                item.className = "plano-beneficio";
                item.textContent = "✓ " + beneficio;
                lista.appendChild(item);
            }

            cartao.appendChild(lista);
        }

        const accao = document.createElement("span");
        accao.className = "plano-acao";
        accao.textContent = p.id === "mensal"
            ? "Escolher plano mensal"
            : "Escolher plano semestral";
        cartao.appendChild(accao);

        cartao.addEventListener("click", () => escolherPlano(p.id));
        listaPlanos.appendChild(cartao);
    }
}

function escolherPlano(id) {
    planoEscolhido = id;
    desenharPlanos();
    actualizarBotao();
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

function actualizarBotao() {
    const p = planoSelecionado();
    texto(btnPagar, p ? `Pagar ${p.valorMzn} MT` : "Pagar");
}

// ---------- FormulÃ¡rio ----------

function metodoEscolhido() { return form.querySelector('input[name="metodo"]:checked').value; }

function normalizarTelefone(t) {
    let n = String(t || "").replace(/[\s().-]/g, "");
    if (n.startsWith("+258")) n = n.slice(4);
    else if (n.startsWith("00258")) n = n.slice(5);
    else if (n.length === 12 && n.startsWith("258")) n = n.slice(3);
    return /^\d{9}$/.test(n) ? n : null;
}

// ValidaÃ§Ã£o sÃ³ para ajudar o aluno; o backend valida tudo outra vez.
function validarLocal(metodo, tel) {
    if (!tel) return "Escreve um nÃºmero com 9 dÃ­gitos.";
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
        // SÃ³ estes trÃªs campos seguem para o backend.
        const r = await chamar("criarPagamento")({ planoId: planoEscolhido, metodo, telefone });
        acompanhar(r.data.pagamentoId, r.data);
    } catch (erro) {
        const id = erro && erro.details && erro.details.pagamentoId;
        if (id) { acompanhar(id, null); return; }          // jÃ¡ havia um pagamento em curso: retoma-o
        mostrarErroForm(mensagemDeErro(erro));
        btnPagar.disabled = false;
        actualizarBotao();
    }
});

function mostrarErroForm(msg) {
    texto(erroForm, msg);
    erroForm.className = "mensagem erro";
}

function mensagemDeErro(erro) {
    const codigo = erro && erro.code;
    if (codigo === "functions/not-found" || codigo === "functions/unavailable" || codigo === "functions/internal") {
        return "Os pagamentos estÃ£o temporariamente indisponÃ­veis. Tenta novamente mais tarde.";
    }
    if (codigo === "functions/unauthenticated") return "Inicia sessÃ£o para continuar.";
    return (erro && erro.message) || "NÃ£o foi possÃ­vel iniciar o pagamento. Tenta novamente.";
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
        mostrarEstado("PENDING", "NÃ£o conseguimos actualizar o estado automaticamente. Usa â€œVerificar agoraâ€.", null);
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
            ? `A tua subscriÃ§Ã£o estÃ¡ activa atÃ© ${formatarData(expiraMs)}.`
            : "A tua subscriÃ§Ã£o estÃ¡ activa.");
        botoes({ sucesso: true });
        if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    } else if (est === "FAILED" || est === "CANCELLED" || est === "REJEITADO") {
        caixa.className = "estado erro";
        texto($("estado-titulo"), "O pagamento nÃ£o foi concluÃ­do");
        texto($("estado-texto"), mensagem || "NÃ£o foi cobrado nenhum valor. Podes tentar novamente.");
        botoes({ novamente: true });
        if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    } else if (est === "RECONCILIATION_REQUIRED") {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Estamos a confirmar o teu pagamento");
        texto($("estado-texto"), "NÃ£o repitas o pagamento. Podes sair desta pÃ¡gina: o resultado aparece no teu histÃ³rico.");
        botoes({ verificar: true });
    } else if (est === "REFUNDED") {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Pagamento devolvido");
        texto($("estado-texto"), mensagem || "Este pagamento foi devolvido.");
        botoes({ novamente: true });
    } else {
        caixa.className = "estado info";
        texto($("estado-titulo"), "Confirma no teu telemÃ³vel");
        texto($("estado-texto"), mensagem
            || `Vai aparecer um pedido do ${metodo} no teu telemÃ³vel. Introduz o PIN para concluir. Esta pÃ¡gina actualiza sozinha.`);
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
    setTimeout(() => { bloqueioVerificar = false; btn.disabled = false; }, 15000);   // no mÃ¡x. 1 consulta / 15 s
});

$("btn-novamente").addEventListener("click", () => {
    if (cancelarEscuta) { cancelarEscuta(); cancelarEscuta = null; }
    pagamentoActual = null;
    estado.style.display = "none";
    listaPlanos.style.display = "grid";
    form.style.display = "block";
    btnPagar.disabled = false;
    actualizarBotao();
});

// ---------- Arranque ----------

async function carregarPlanos() {
    if (!PAGAMENTOS_ACTIVOS) { planos = PLANOS_VISUAIS; return; }
    try {
        const r = await chamar("listarPlanos")();
        planos = Array.isArray(r.data) ? r.data : [];
    } catch (e) {
        planos = [];
        texto(aviso, "NÃ£o foi possÃ­vel carregar os planos. Tenta novamente mais tarde.");
        aviso.className = "aviso erro";
    }
}

async function iniciar() {
    if (!PAGAMENTOS_ACTIVOS) {
        texto(aviso, "Os pagamentos ainda nÃ£o estÃ£o disponÃ­veis. Em breve poderÃ¡s subscrever aqui.");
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
            texto(aviso, "Para subscrever, inicia sessÃ£o ou cria a tua conta.");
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



