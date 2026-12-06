// Subscrição e histórico de pagamentos na página da conta.
// Só mostra algo quando PAGAMENTOS_ACTIVOS = true (ver pagamentos-config.js).

import { auth } from "./firebase-config.js";
import { db } from "./firebase-db.js";
import { PAGAMENTOS_ACTIVOS } from "./pagamentos-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc, getDocs, collection, query, where, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const secao = document.getElementById("secao-pagamentos");

const METODOS = { MPESA: "M-Pesa", EMOLA: "e-Mola" };
const PLANOS = { mensal: "Mensal", semestral: "Semestral" };
const ESTADOS = {
    PAID: ["Pago", "ok"],
    CRIADO: ["Em processamento", "espera"],
    PENDING: ["Em processamento", "espera"],
    PROCESSING: ["Em processamento", "espera"],
    RECONCILIATION_REQUIRED: ["Em verificação", "espera"],
    FAILED: ["Falhou", "erro"],
    REJEITADO: ["Falhou", "erro"],
    CANCELLED: ["Cancelado", "erro"],
    REFUNDED: ["Devolvido", "espera"]
};

const ms = (t) => (t && typeof t.toMillis === "function" ? t.toMillis() : null);
const data = (valor, comHora) => new Date(valor).toLocaleString("pt-PT", comHora
    ? { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "2-digit", year: "numeric" });

function desenharSubscricao(sub) {
    const caixa = document.getElementById("subscricao");
    caixa.textContent = "";
    const agora = Date.now();
    const exp = sub ? ms(sub.expiraEm) : null;
    const activa = !!(sub && sub.activa && exp && exp > agora);

    const titulo = document.createElement("p");
    titulo.className = "sub-titulo " + (activa ? "ok" : "sem");
    const detalhe = document.createElement("p");
    detalhe.className = "sub-detalhe";

    if (activa) {
        titulo.textContent = "Subscrição activa";
        const nome = PLANOS[sub.planoId] || "";
        detalhe.textContent = (nome ? `Plano ${nome} · ` : "") + `válida até ${data(exp, false)}`;
    } else {
        titulo.textContent = "Sem subscrição activa";
        detalhe.textContent = exp ? `A última terminou em ${data(exp, false)}.` : "Subscreve para aceder aos conteúdos exclusivos.";
    }
    const ver = document.createElement("a");
    ver.href = "planos.html";
    ver.className = "btn-link";
    ver.textContent = activa ? "Renovar" : "Ver planos";
    caixa.append(titulo, detalhe, ver);
}

function desenharHistorico(lista) {
    const ul = document.getElementById("historico");
    ul.textContent = "";
    if (lista.length === 0) {
        const li = document.createElement("li");
        li.className = "vazio";
        li.textContent = "Ainda não tens pagamentos.";
        ul.appendChild(li);
        return;
    }
    for (const p of lista) {
        const [rotulo, classe] = ESTADOS[p.estado] || ["Em verificação", "espera"];
        const li = document.createElement("li");
        li.className = "pag-item";

        const topo = document.createElement("div");
        topo.className = "pag-topo";
        const plano = document.createElement("strong");
        plano.textContent = `Plano ${PLANOS[p.planoId] || p.planoId || ""}`.trim();
        const badge = document.createElement("span");
        badge.className = "badge " + classe;
        badge.textContent = rotulo;
        topo.append(plano, badge);

        const meio = document.createElement("div");
        meio.className = "pag-meio";
        meio.textContent = `${p.valorMzn} MT · ${METODOS[p.metodo] || p.metodo || ""}`;

        const fim = document.createElement("div");
        fim.className = "pag-fim";
        const quando = ms(p.criadoEm);
        fim.textContent = quando ? data(quando, true) : "";

        li.append(topo, meio, fim);

        // O recibo oficial só é mostrado se o endereço for seguro (https)
        const url = p.recibo && typeof p.recibo.url === "string" ? p.recibo.url : "";
        if (p.estado === "PAID" && url.startsWith("https://")) {
            const a = document.createElement("a");
            a.href = url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.className = "pag-recibo";
            a.textContent = p.recibo.numero ? `Recibo ${p.recibo.numero}` : "Ver recibo";
            li.appendChild(a);
        }
        ul.appendChild(li);
    }
}

async function carregar(user) {
    secao.style.display = "block";
    try {
        const sub = await getDoc(doc(db, "subscricoes", user.uid));
        desenharSubscricao(sub.exists() ? sub.data() : null);
    } catch (e) {
        document.getElementById("subscricao").textContent = "Não foi possível carregar a tua subscrição.";
    }
    try {
        const r = await getDocs(query(collection(db, "pagamentos"), where("uid", "==", user.uid), limit(50)));
        const lista = r.docs.map((d) => d.data()).sort((a, b) => (ms(b.criadoEm) || 0) - (ms(a.criadoEm) || 0));
        desenharHistorico(lista);
    } catch (e) {
        document.getElementById("historico").textContent = "Não foi possível carregar o histórico.";
    }
}

if (PAGAMENTOS_ACTIVOS && secao) {
    onAuthStateChanged(auth, (user) => { if (user) carregar(user); });
}
