// Pesquisa dentro dos exercícios.
// - Descobre sozinha os exercícios a partir das páginas de temas (ex.: temas.html),
//   por isso, quando acrescentares um exercício à lista do tema, ele passa a ser pesquisável.
// - Abre a partir da lupa do cabeçalho (PC) ou de "Pesquisa" no menu do telemóvel.
// - Ao escolher um resultado, abre o exercício, destaca as palavras e leva-te ao sítio certo.

const RAIZ = new URL(".", import.meta.url);
const url = (caminho) => new URL(caminho, RAIZ);

// Disciplinas pesquisáveis: nome + página que lista os temas e exercícios.
// Quando houver outras disciplinas, basta acrescentar uma linha aqui.
const DISCIPLINAS = [
    { nome: "Contabilidade Básica", pagina: "temas.html" }
];

// O que conta como "bloco" de texto num exercício (a mesma regra é usada ao indexar e ao destacar)
const SELECTOR_BLOCOS =
    ".exercicio p:not(.legenda), .exercicio li, .exercicio h2, .exercicio h3, .exercicio tr";

const CHAVE_CACHE = "ei_indice_pesquisa_v1";
const VALIDADE_CACHE_MS = 10 * 60 * 1000;

// ---------- Texto: normalização sem acentos (1 letra -> 1 letra) ----------

function normalizar(texto) {
    let saida = "";
    for (let i = 0; i < texto.length; i++) {
        saida += texto[i].normalize("NFD")[0].toLowerCase();
    }
    return saida;
}

function limparEspacos(texto) {
    return texto.replace(/\s+/g, " ").trim();
}

function escaparHtml(texto) {
    return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function palavrasDe(consulta) {
    return normalizar(consulta).split(/\s+/).filter(Boolean);
}

// Intervalos [início, fim) onde aparece alguma das palavras
function intervalos(textoNorm, palavras) {
    const lista = [];
    palavras.forEach((p) => {
        let pos = textoNorm.indexOf(p);
        while (pos !== -1) {
            lista.push([pos, pos + p.length]);
            pos = textoNorm.indexOf(p, pos + p.length);
        }
    });
    lista.sort((a, b) => a[0] - b[0]);
    const fundidos = [];
    lista.forEach((iv) => {
        const ultimo = fundidos[fundidos.length - 1];
        if (ultimo && iv[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], iv[1]);
        else fundidos.push([iv[0], iv[1]]);
    });
    return fundidos;
}

// ---------- Índice (construído no navegador, sem passos manuais) ----------

function blocosDe(raiz) {
    return [...raiz.querySelectorAll(SELECTOR_BLOCOS)];
}

function textoDoBloco(el) {
    if (el.tagName === "TR") {
        return limparEspacos([...el.children].map((c) => c.textContent).join(" "));
    }
    return limparEspacos(el.textContent);
}

async function obterHtml(endereco) {
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error("Falha ao carregar " + endereco);
    return new DOMParser().parseFromString(await resposta.text(), "text/html");
}

async function construirIndice() {
    const indice = [];

    for (const disciplina of DISCIPLINAS) {
        let paginaTemas;
        const enderecoTemas = url(disciplina.pagina);
        try {
            paginaTemas = await obterHtml(enderecoTemas.href);
        } catch (e) {
            continue;
        }

        const exercicios = [];
        paginaTemas.querySelectorAll("section.disciplinas details").forEach((det) => {
            const tema = limparEspacos(det.querySelector("summary")?.textContent || "");
            det.querySelectorAll(".lista-disciplinas a").forEach((a) => {
                const href = a.getAttribute("href");
                if (!href || href === "#") return;
                exercicios.push({
                    disciplina: disciplina.nome,
                    tema,
                    titulo: limparEspacos(a.textContent),
                    url: new URL(href, enderecoTemas).href
                });
            });
        });

        await Promise.all(exercicios.map(async (ex) => {
            try {
                const doc = await obterHtml(ex.url);
                ex.blocos = blocosDe(doc).map((el, n) => ({ n, texto: textoDoBloco(el) }))
                    .filter((b) => b.texto.length > 0);
            } catch (e) {
                ex.blocos = [];
            }
        }));

        indice.push(...exercicios);
    }
    return indice;
}

function prepararNormalizados(indice) {
    indice.forEach((ex) => {
        ex.cabecalhoNorm = normalizar(`${ex.disciplina} ${ex.tema} ${ex.titulo}`);
        ex.blocos.forEach((b) => { b.norm = normalizar(b.texto); });
    });
    return indice;
}

let promessaIndice = null;

function obterIndice() {
    if (promessaIndice) return promessaIndice;

    promessaIndice = (async () => {
        try {
            const guardado = JSON.parse(sessionStorage.getItem(CHAVE_CACHE) || "null");
            if (guardado && Date.now() - guardado.quando < VALIDADE_CACHE_MS) {
                return prepararNormalizados(guardado.indice);
            }
        } catch (e) { /* ignora cache inválida */ }

        const indice = await construirIndice();
        try {
            sessionStorage.setItem(CHAVE_CACHE, JSON.stringify({ quando: Date.now(), indice }));
        } catch (e) { /* sem espaço ou sem acesso */ }
        return prepararNormalizados(indice);
    })();

    return promessaIndice;
}

// ---------- Pesquisar ----------

function pesquisar(indice, consulta) {
    const palavras = palavrasDe(consulta);
    const resultados = [];

    indice.forEach((ex) => {
        const noTitulo = palavras.every((p) => ex.cabecalhoNorm.includes(p));
        const encontrados = ex.blocos.filter((b) => palavras.every((p) => b.norm.includes(p)));
        if (!noTitulo && encontrados.length === 0) return;
        resultados.push({
            ex,
            noTitulo,
            blocos: encontrados,
            pontos: (noTitulo ? 100 : 0) + encontrados.length
        });
    });

    resultados.sort((a, b) => b.pontos - a.pontos);
    return { palavras, resultados };
}

function trecho(bloco, palavras) {
    const ivs = intervalos(bloco.norm, palavras);
    const primeiro = ivs.length ? ivs[0][0] : 0;
    const inicio = Math.max(0, primeiro - 50);
    const fim = Math.min(bloco.texto.length, inicio + 150);

    let html = "";
    let cursor = inicio;
    ivs.forEach(([a, b]) => {
        if (b <= inicio || a >= fim) return;
        const aa = Math.max(a, inicio);
        const bb = Math.min(b, fim);
        html += escaparHtml(bloco.texto.slice(cursor, aa));
        html += "<mark>" + escaparHtml(bloco.texto.slice(aa, bb)) + "</mark>";
        cursor = bb;
    });
    html += escaparHtml(bloco.texto.slice(cursor, fim));
    return (inicio > 0 ? "…" : "") + html + (fim < bloco.texto.length ? "…" : "");
}

function enderecoDestino(ex, consulta, n) {
    const alvo = new URL(ex.url);
    if (consulta) alvo.searchParams.set("destacar", consulta);
    if (n !== undefined) alvo.searchParams.set("bloco", String(n));
    return alvo.href;
}

// ---------- Janela de pesquisa ----------

const css = document.createElement("link");
css.rel = "stylesheet";
css.href = url("Estilos/style_pesquisa.css").href;
document.head.appendChild(css);

const fundo = document.createElement("div");
fundo.className = "pesq-fundo";
fundo.hidden = true;
fundo.innerHTML = `
    <div class="pesq-caixa" role="dialog" aria-modal="true" aria-label="Pesquisar nos exercícios">
        <div class="pesq-topo">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="search" class="pesq-input" placeholder="Pesquisar nos exercícios..."
                   autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
            <button type="button" class="pesq-fechar" aria-label="Fechar pesquisa">
                <i class="fa-solid fa-xmark"></i>
            </button>
        </div>
        <div class="pesq-resultados"></div>
    </div>
`;
document.body.appendChild(fundo);

const caixa = fundo.querySelector(".pesq-caixa");
const campo = fundo.querySelector(".pesq-input");
const lista = fundo.querySelector(".pesq-resultados");

let indiceAtual = null;
let itemAtivo = -1;

function itens() {
    return [...lista.querySelectorAll(".pesq-item")];
}

function marcarAtivo(i) {
    const todos = itens();
    if (!todos.length) { itemAtivo = -1; return; }
    itemAtivo = (i + todos.length) % todos.length;
    todos.forEach((el, k) => el.classList.toggle("ativo", k === itemAtivo));
    todos[itemAtivo].scrollIntoView({ block: "nearest" });
}

function mensagem(texto) {
    lista.innerHTML = `<p class="pesq-msg">${escaparHtml(texto)}</p>`;
    itemAtivo = -1;
}

function mostrarTodos(indice) {
    if (!indice.length) { mensagem("Ainda não há exercícios para pesquisar."); return; }
    let html = '<p class="pesq-titulo">Exercícios disponíveis</p>';
    let temaAnterior = "";
    indice.forEach((ex) => {
        const grupo = `${ex.disciplina} › ${ex.tema}`;
        if (grupo !== temaAnterior) {
            html += `<p class="pesq-grupo">${escaparHtml(grupo)}</p>`;
            temaAnterior = grupo;
        }
        html += `<a class="pesq-item" href="${escaparHtml(enderecoDestino(ex))}">
                    <span class="pesq-nome">${escaparHtml(ex.titulo)}</span>
                 </a>`;
    });
    lista.innerHTML = html;
    marcarAtivo(-1);
    itemAtivo = -1;
}

function mostrarResultados(indice, consulta) {
    const { palavras, resultados } = pesquisar(indice, consulta);
    if (!resultados.length) {
        mensagem(`Nada encontrado para "${consulta}". Tenta outra palavra.`);
        return;
    }

    let html = "";
    resultados.forEach(({ ex, blocos }) => {
        html += `<div class="pesq-exercicio">
                    <p class="pesq-grupo">${escaparHtml(ex.disciplina)} › ${escaparHtml(ex.tema)}</p>
                    <a class="pesq-item pesq-cabeca" href="${escaparHtml(enderecoDestino(ex, consulta))}">
                        <span class="pesq-nome">${escaparHtml(ex.titulo)}</span>
                    </a>`;
        blocos.slice(0, 3).forEach((b) => {
            html += `<a class="pesq-item pesq-trecho" href="${escaparHtml(enderecoDestino(ex, consulta, b.n))}">
                        ${trecho(b, palavras)}
                     </a>`;
        });
        if (blocos.length > 3) {
            html += `<a class="pesq-item pesq-mais" href="${escaparHtml(enderecoDestino(ex, consulta, blocos[3].n))}">
                        + ${blocos.length - 3} ocorrência${blocos.length - 3 > 1 ? "s" : ""} neste exercício
                     </a>`;
        }
        html += "</div>";
    });
    lista.innerHTML = html;
    marcarAtivo(0);
}

function atualizar() {
    if (!indiceAtual) return;
    const consulta = campo.value.trim();
    if (consulta.length < 2) { mostrarTodos(indiceAtual); return; }
    mostrarResultados(indiceAtual, consulta);
}

async function abrirPesquisa() {
    fundo.hidden = false;
    document.body.classList.add("pesq-aberta");
    campo.focus();

    if (!indiceAtual) {
        mensagem("A preparar a pesquisa...");
        indiceAtual = await obterIndice();
    }
    atualizar();
}

function fecharPesquisa() {
    fundo.hidden = true;
    document.body.classList.remove("pesq-aberta");
}

campo.addEventListener("input", atualizar);
fundo.addEventListener("click", (e) => { if (e.target === fundo) fecharPesquisa(); });
fundo.querySelector(".pesq-fechar").addEventListener("click", fecharPesquisa);

campo.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); marcarAtivo(itemAtivo + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); marcarAtivo(itemAtivo - 1); }
    else if (e.key === "Enter") {
        const todos = itens();
        const alvo = todos[itemAtivo] || todos[0];
        if (alvo) { e.preventDefault(); window.location.href = alvo.href; }
    }
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !fundo.hidden) fecharPesquisa();
});

// A lupa do cabeçalho e o "Pesquisa" do menu lateral (funciona mesmo para elementos criados depois)
document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    if (a.matches("[data-pesquisa]") || a.querySelector(".fa-magnifying-glass")) {
        if (a.closest(".pesq-caixa")) return;
        e.preventDefault();
        abrirPesquisa();
    }
});

// ---------- Destaque na página de destino ----------

function destacarNaPagina() {
    const params = new URLSearchParams(window.location.search);
    const consulta = params.get("destacar");
    if (!consulta) return;

    const palavras = palavrasDe(consulta);
    const raiz = document.querySelector(".exercicio");
    if (!raiz || !palavras.length) return;

    // Marca as palavras em todos os textos do exercício
    const caminhante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
        acceptNode(no) {
            const pai = no.parentElement;
            if (!pai || pai.closest(".legenda, .voltar, script, style, mark, .trac")) return NodeFilter.FILTER_REJECT;
            return no.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        }
    });
    const nos = [];
    while (caminhante.nextNode()) nos.push(caminhante.currentNode);

    nos.forEach((no) => {
        const texto = no.nodeValue;
        const ivs = intervalos(normalizar(texto), palavras);
        if (!ivs.length) return;
        const frag = document.createDocumentFragment();
        let cursor = 0;
        ivs.forEach(([a, b]) => {
            if (a > cursor) frag.appendChild(document.createTextNode(texto.slice(cursor, a)));
            const m = document.createElement("mark");
            m.className = "ei-destaque";
            m.textContent = texto.slice(a, b);
            frag.appendChild(m);
            cursor = b;
        });
        if (cursor < texto.length) frag.appendChild(document.createTextNode(texto.slice(cursor)));
        no.parentNode.replaceChild(frag, no);
    });

    // Leva o utilizador ao bloco escolhido (ou à primeira ocorrência)
    const n = params.get("bloco");
    let alvo = null;
    if (n !== null) alvo = blocosDe(document)[Number(n)] || null;
    if (!alvo) alvo = raiz.querySelector("mark.ei-destaque");

    if (alvo) {
        const rolar = () => {
            alvo.scrollIntoView({ behavior: "smooth", block: "center" });
            alvo.classList.add("ei-bloco-atual");
            setTimeout(() => alvo.classList.remove("ei-bloco-atual"), 2600);
        };
        // Espera o layout e as fontes assentarem antes de rolar
        if (document.readyState === "complete") setTimeout(rolar, 150);
        else window.addEventListener("load", () => setTimeout(rolar, 150));
    }

    // Botão para limpar o destaque
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "ei-limpar-destaque";
    chip.innerHTML = '<i class="fa-solid fa-xmark"></i> Limpar destaque';
    chip.addEventListener("click", () => {
        document.querySelectorAll("mark.ei-destaque").forEach((m) => {
            m.replaceWith(document.createTextNode(m.textContent));
        });
        raiz.normalize();
        chip.remove();
        const limpo = new URL(window.location.href);
        limpo.searchParams.delete("destacar");
        limpo.searchParams.delete("bloco");
        history.replaceState(null, "", limpo.href);
    });
    document.body.appendChild(chip);
}

destacarNaPagina();
