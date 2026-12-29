// Janela "Explorar videoaulas". Os links estão em videos.js.
import { PLAYLISTS, EPISODIOS } from "./videos.js";

const PLATAFORMAS = {
    youtube: {
        nome: "YouTube", icone: "fa-youtube", dominios: ["youtube.com", "youtu.be"],
        android: "https://play.google.com/store/apps/details?id=com.google.android.youtube",
        ios: "https://apps.apple.com/app/youtube/id544007664"
    },
    vimeo: {
        nome: "Vimeo", icone: "fa-vimeo-v", dominios: ["vimeo.com"],
        android: "https://play.google.com/store/apps/details?id=com.vimeo.android.videoapp",
        ios: "https://apps.apple.com/app/vimeo/id425194759"
    },
    facebook: {
        nome: "Facebook", icone: "fa-facebook", dominios: ["facebook.com", "fb.watch"],
        android: "https://play.google.com/store/apps/details?id=com.facebook.katana",
        ios: "https://apps.apple.com/app/facebook/id284882215"
    }
};

// Só conta um link https que seja mesmo da plataforma indicada
function valido(link, chave) {
    try {
        const u = new URL(link);
        return u.protocol === "https:" &&
            PLATAFORMAS[chave].dominios.some((d) => u.hostname === d || u.hostname.endsWith("." + d));
    } catch {
        return false;
    }
}

function el(etiqueta, atributos = {}, ...filhos) {
    const e = document.createElement(etiqueta);
    Object.entries(atributos).forEach(([k, v]) => e.setAttribute(k, v));
    e.append(...filhos);
    return e;
}

const externa = (href, ...filhos) =>
    el("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...filhos);

const disponiveis = (links) =>
    Object.keys(PLATAFORMAS).filter((c) => valido(links[c], c));

const botoes = (links) =>
    el("div", { class: "video-opcoes" }, ...disponiveis(links).map((c) =>
        externa(links[c],
            el("i", { class: "fa-brands " + PLATAFORMAS[c].icone, "aria-hidden": "true" }),
            " " + PLATAFORMAS[c].nome)));

function criarPainel() {
    const fechar = el("button", { type: "button", class: "video-fechar", "aria-label": "Fechar" }, "×");
    const painel = el("dialog", { class: "video-painel", "aria-labelledby": "video-titulo" },
        fechar, el("h2", { id: "video-titulo" }, "Contabilidade do Zero"));

    if (disponiveis(PLAYLISTS).length) {
        painel.append(el("h3", {}, "Playlists completas"), botoes(PLAYLISTS));
    }

    const episodios = EPISODIOS.filter((ep) => disponiveis(ep).length);
    if (episodios.length) {
        painel.append(el("h3", {}, "Episódios"), ...episodios.map((ep) =>
            el("details", { name: "episodio" },
                el("summary", {}, ep.titulo ? `${ep.codigo}: ${ep.titulo}` : ep.codigo),
                botoes(ep))));
    }

    // Aviso: só mostra as aplicações das plataformas que têm links
    const emUso = Object.keys(PLATAFORMAS).filter((c) =>
        [PLAYLISTS, ...EPISODIOS].some((l) => valido(l[c], c)));
    painel.append(el("div", { class: "video-aviso" },
        el("p", {}, "Se tiveres a aplicação instalada, podes assistir por ela: a reprodução pode ser mais confortável e dar mais controlo sobre a qualidade do vídeo, o que ajuda a gerir os teus dados móveis. O consumo depende das definições de cada plataforma. Também podes assistir no navegador, sem instalar nada."),
        el("ul", {}, ...emUso.map((c) => el("li", {},
            PLATAFORMAS[c].nome + ": ",
            externa(PLATAFORMAS[c].android, "Android"), " · ",
            externa(PLATAFORMAS[c].ios, "iPhone"))))));

    fechar.addEventListener("click", () => painel.close());
    painel.addEventListener("click", (e) => { if (e.target === painel) painel.close(); });
    document.body.append(painel);
    return painel;
}

const botao = document.querySelector(".botao-video");
let painel;

botao?.addEventListener("click", (e) => {
    if (!window.HTMLDialogElement) return;   // navegador antigo: segue o link do YouTube
    e.preventDefault();
    painel ??= criarPainel();
    painel.showModal();
});
