// Carrega conteúdo protegido. A autorização é sempre confirmada pela Cloud Function.
import { auth, app } from "./firebase-config.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const obterConteudo = httpsCallable(getFunctions(app, "africa-south1"), "obterConteudoPremium");

function mostrarBloqueio(area, mensagem, precisaEntrar = false) {
    const feedback = area.querySelector(".premium-gate-feedback");
    const botao = area.querySelector(".premium-load-button");
    if (feedback) feedback.textContent = mensagem;
    if (botao) {
        botao.textContent = precisaEntrar ? "Iniciar sessão" : "Ver planos Premium";
        botao.onclick = () => {
            window.location.href = precisaEntrar
                ? `../Cadastro/login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`
                : "../planos.html";
        };
    }
}

function activarExplicacoes(area) {
    const overlay = area.querySelector(".explicacao-overlay");
    if (!overlay) return;
    const fechar = overlay.querySelector(".fechar-explicacao");
    const botoes = [...overlay.querySelectorAll("[data-selecionar-operacao]")];
    const conteudos = [...overlay.querySelectorAll("[data-explicacao]")];
    const titulo = overlay.querySelector("#explicacao-titulo");
    let ultimoFoco = null;
    const seleccionar = (numero) => {
        botoes.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.selecionarOperacao === String(numero))));
        conteudos.forEach((item) => { item.hidden = item.dataset.explicacao !== String(numero); });
        if (titulo) titulo.textContent = `Explicação do lançamento ${numero}`;
        const corpo = overlay.querySelector("#explicacao-corpo");
        if (corpo) corpo.scrollTop = 0;
    };
    const abrir = (numero) => {
        ultimoFoco = document.activeElement;
        seleccionar(numero);
        overlay.classList.add("ativo");
        overlay.setAttribute("aria-hidden", "false");
        document.body.classList.add("explicacao-aberta");
        if (fechar) fechar.focus();
    };
    const fecharPainel = () => {
        overlay.classList.remove("ativo");
        overlay.setAttribute("aria-hidden", "true");
        document.body.classList.remove("explicacao-aberta");
        if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
    };
    area.querySelectorAll("[data-operacao]").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.operacao)));
    botoes.forEach((b) => b.addEventListener("click", () => seleccionar(b.dataset.selecionarOperacao)));
    if (fechar) fechar.addEventListener("click", fecharPainel);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) fecharPainel(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && overlay.classList.contains("ativo")) fecharPainel(); });
}

function activarResolucao(area) {
    const botao = area.querySelector(".botao-resolucao");
    const resolucao = area.querySelector(".resolucao");
    if (!resolucao) return;

    // O fragmento Premium chega sem o botão original da página. Depois de
    // autorizado pelo servidor, a resolução deve ficar visível imediatamente.
    resolucao.hidden = false;

    // Preserva o alinhamento original das descrições no Diário Geral.
    // A coluna c11 contém contas e descrições; datas, folios e valores
    // mantêm os alinhamentos próprios definidos no conteúdo.
    if (!area.querySelector("#premium-diario-alinhamento")) {
        const estilo = document.createElement("style");
        estilo.id = "premium-diario-alinhamento";
        estilo.textContent = `
            .resolucao .diario td.c11,
            .resolucao .diario td.c11 > div {
                text-align: left !important;
            }
        `;
        area.appendChild(estilo);
    }

    if (botao) {
        const texto = botao.querySelector("span");
        const icone = botao.querySelector("i");
        const mostrar = (visivel) => {
            resolucao.hidden = !visivel;
            botao.setAttribute("aria-expanded", String(visivel));
            if (texto) texto.textContent = visivel ? "Esconder Resolução" : "Ver Resolução";
            if (icone) icone.className = visivel ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
        };
        mostrar(true);
        botao.addEventListener("click", () => mostrar(resolucao.hidden));
    }

    area.addEventListener("click", (evento) => {
        const link = evento.target.closest('a[href^="#"]');
        if (!link) return;
        const id = decodeURIComponent(link.getAttribute("href").slice(1));
        const alvo = area.querySelector(`#${CSS.escape(id)}`);
        if (!alvo || !resolucao.contains(alvo)) return;
        evento.preventDefault();
        resolucao.hidden = false;
        requestAnimationFrame(() => alvo.scrollIntoView({ behavior: "smooth", block: "start" }));
    });
}

document.querySelectorAll("[data-premium-content]").forEach((area) => {
    const chave = area.dataset.premiumContent;
    let utilizadorActual = null;
    onAuthStateChanged(auth, (user) => {
        utilizadorActual = user;
        const botao = area.querySelector(".premium-load-button");
        if (!user) mostrarBloqueio(area, "Cria uma conta ou inicia sessão e consulta os planos para desbloquear este conteúdo.", true);
        else if (botao && !area.dataset.carregado) {
            botao.textContent = "Aceder à resolução";
            botao.onclick = async () => {
                botao.disabled = true;
                botao.textContent = "A verificar acesso…";
                try {
                    const resultado = await obterConteudo({ chave });
                    area.innerHTML = resultado.data.html;
                    area.dataset.carregado = "true";
                    activarResolucao(area);
                    activarExplicacoes(area);
                } catch (erro) {
                    if (erro.code === "functions/permission-denied") {
                        mostrarBloqueio(area, "Este conteúdo é pago. Escolhe um plano Premium para aceder à resolução completa.");
                    } else if (erro.code === "functions/unauthenticated") {
                        mostrarBloqueio(area, "Inicia sessão para verificar o teu acesso.", true);
                    } else {
                        mostrarBloqueio(area, "Não foi possível carregar o conteúdo. Verifica a ligação e tenta novamente.");
                    }
                } finally {
                    const actual = area.querySelector(".premium-load-button");
                    if (actual) actual.disabled = false;
                }
            };
        }
    });
});
