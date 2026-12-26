// Menu do site: barra lateral no telemóvel (três pontinhos) e estado de login no cabeçalho.
// Funciona em todas as páginas, em qualquer pasta, porque calcula os endereços a partir deste ficheiro.

// A pesquisa e o menu não dependem do Firebase: se o Firebase falhar, o menu continua a funcionar.
import "./pesquisa.js";

const RAIZ = new URL(".", import.meta.url);
const url = (caminho) => new URL(caminho, RAIZ).href;
const CHAVE_NOME = "ei_nome";

// Carrega o CSS do menu
const css = document.createElement("link");
css.rel = "stylesheet";
css.href = url("Estilos/style_menu.css");
document.head.appendChild(css);

function primeiroNome(nome) {
    return (nome || "").trim().split(/\s+/)[0] || "Conta";
}

function escapar(texto) {
    const d = document.createElement("div");
    d.textContent = texto;
    return d.innerHTML;
}

// ---------- Barra lateral (telemóvel) ----------

const painel = document.createElement("aside");
painel.className = "menu-lateral";
painel.setAttribute("aria-hidden", "true");
painel.innerHTML = `
    <div class="menu-lateral-topo">
        <span>Menu</span>
        <button type="button" class="menu-fechar" aria-label="Fechar menu">
            <i class="fa-solid fa-xmark"></i>
        </button>
    </div>
    <div class="menu-lateral-links" role="navigation">
        <a href="${url("index.html")}"><i class="fa-solid fa-house"></i> Início</a>
        <a href="#" data-pesquisa><i class="fa-solid fa-magnifying-glass"></i> Pesquisa</a>
        <a href="${url("planos.html")}"><i class="fa-solid fa-crown"></i> Planos</a>
        <a href="${url("Cadastro/login.html")}" data-conta><i class="fa-solid fa-user"></i> <span>Entrar</span></a>
        <a href="${url("sobre_EI.html")}"><i class="fa-solid fa-circle-info"></i> Sobre</a>
    </div>
`;

const fundo = document.createElement("div");
fundo.className = "menu-fundo";

document.body.appendChild(fundo);
document.body.appendChild(painel);

function abrir() {
    painel.classList.add("aberto");
    fundo.classList.add("aberto");
    painel.setAttribute("aria-hidden", "false");
    document.body.classList.add("menu-aberto");
}

function fechar() {
    painel.classList.remove("aberto");
    fundo.classList.remove("aberto");
    painel.setAttribute("aria-hidden", "true");
    document.body.classList.remove("menu-aberto");
}

document.querySelectorAll("header .menu-mobile").forEach((botao) => {
    botao.addEventListener("click", abrir);
});
painel.querySelector(".menu-fechar").addEventListener("click", fechar);
fundo.addEventListener("click", fechar);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
painel.querySelectorAll("a").forEach((a) => a.addEventListener("click", fechar));

// Se o ecrã crescer para PC com o menu aberto, fecha-o
window.matchMedia("(min-width: 701px)").addEventListener("change", (e) => { if (e.matches) fechar(); });

// ---------- Estado de login ("Entrar" <-> nome do utilizador) ----------

function ligacoesDeConta() {
    return [
        ...document.querySelectorAll('header nav a[href$="Cadastro/login.html"]'),
        ...painel.querySelectorAll("a[data-conta]")
    ];
}

function aplicarUtilizador(nome) {
    // "Começar gratuitamente": quem já tem sessão vai para o Início; quem não tem, cria conta
    document.querySelectorAll("a[data-comecar]").forEach((a) => {
        a.href = url(nome ? "index.html" : "Cadastro/cadastro.html");
    });

    ligacoesDeConta().forEach((a) => {
        if (nome) {
            a.href = url("conta.html");
            a.innerHTML = `<i class="fa-solid fa-circle-user"></i> <span>${escapar(primeiroNome(nome))}</span>`;
            a.title = "A minha conta";
        } else {
            a.href = url("Cadastro/login.html");
            a.innerHTML = `<i class="fa-solid fa-user"></i> <span>Entrar</span>`;
            a.removeAttribute("title");
        }
    });
}

// Mostra logo o nome guardado, para o cabeçalho não "piscar" enquanto o Firebase confirma
try {
    const guardado = localStorage.getItem(CHAVE_NOME);
    if (guardado) aplicarUtilizador(guardado);
} catch (e) { /* sem acesso ao armazenamento local */ }

(async () => {
    try {
        const { auth } = await import("./firebase-config.js");
        const { onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");

        onAuthStateChanged(auth, (user) => {
            if (user) {
                const nome = user.displayName || user.email || "Conta";
                try { localStorage.setItem(CHAVE_NOME, nome); } catch (e) {}
                aplicarUtilizador(nome);
            } else {
                try { localStorage.removeItem(CHAVE_NOME); } catch (e) {}
                aplicarUtilizador(null);
            }
        });
    } catch (e) {
        console.warn("Não foi possível ligar ao Firebase:", e);
    }
})();


/* CONTACTOS: botão de WhatsApp e contactos nas páginas de Privacidade e Termos.
   O número e o e-mail preenchem-se em contactos.js. */
import("./contactos.js").then(({ WHATSAPP, EMAIL }) => {
    const numero = (WHATSAPP || "").replace(/\D/g, "");
    const ligacao = `https://wa.me/${numero}?text=${encodeURIComponent("Olá! Tenho uma dúvida sobre o eiContabilidade.")}`;

    document.querySelectorAll("[data-contacto]").forEach((el) => {
        const partes = [];
        if (EMAIL) partes.push(`e-mail <a href="mailto:${EMAIL}">${EMAIL}</a>`);
        if (numero) partes.push(`WhatsApp <a href="${ligacao}" target="_blank" rel="noopener">+${numero}</a>`);
        if (partes.length) el.innerHTML = `Fala connosco por ${partes.join(" ou ")}.`;
    });

    // O botão aparece só na página inicial
    const inicio = [url("index.html"), url(".")].includes(location.origin + location.pathname);
    if (!numero || !inicio) return;

    const botao = document.createElement("a");
    botao.className = "botao-whatsapp";
    botao.href = ligacao;
    botao.target = "_blank";
    botao.rel = "noopener";
    botao.setAttribute("aria-label", "Falar connosco no WhatsApp");
    botao.innerHTML = '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>';
    document.body.appendChild(botao);
});

/* Ligações Privacidade | Termos no rodapé das páginas que ainda não as têm */
const rodape = document.querySelector("footer");
if (rodape && !rodape.querySelector(".rodape-legal")) {
    rodape.insertAdjacentHTML("beforeend",
        `<p class="rodape-legal"><a href="${url("privacidade.html")}">Privacidade</a><a href="${url("termos.html")}">Termos</a></p>`);
}
