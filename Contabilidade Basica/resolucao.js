// Resolução dos exercícios: botão Ver/Esconder e ligações dos Razões para o Diário Geral
(function () {
    const botao = document.querySelector('.botao-resolucao');
    if (!botao) return;
    const resolucao = document.getElementById(botao.getAttribute('aria-controls'));
    if (!resolucao) return;
    const texto = botao.querySelector('span');
    const icone = botao.querySelector('i');

    function mostrar(visivel) {
        resolucao.hidden = !visivel;
        botao.setAttribute('aria-expanded', String(visivel));
        texto.textContent = visivel ? 'Esconder Resolução' : 'Ver Resolução';
        if (icone) icone.className = visivel ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
    }

    // Destaca todas as linhas do lançamento (a célula do número ocupa rowspan linhas)
    function destacar(linha) {
        const celula = linha.querySelector('td[rowspan]');
        const total = celula ? celula.rowSpan : 1;
        const linhas = [];
        let atual = linha;
        for (let i = 0; i < total && atual; i++) {
            linhas.push(atual);
            atual = atual.nextElementSibling;
        }
        document.querySelectorAll('tr.lancamento-destaque').forEach(tr => tr.classList.remove('lancamento-destaque'));
        void linha.offsetWidth;
        linhas.forEach(tr => tr.classList.add('lancamento-destaque'));
        setTimeout(() => linhas.forEach(tr => tr.classList.remove('lancamento-destaque')), 2600);
    }

    function irPara(alvo, ehLancamento) {
        alvo.scrollIntoView({ behavior: 'smooth', block: ehLancamento ? 'center' : 'start' });
        history.replaceState(null, '', '#' + alvo.id);
        if (ehLancamento) destacar(alvo);
    }

    botao.addEventListener('click', () => mostrar(resolucao.hidden));

    // Ligações internas (índice e números dos Razões) que apontam para dentro da resolução
    document.addEventListener('click', evento => {
        const ligacao = evento.target.closest('a[href^="#"]');
        if (!ligacao) return;
        const id = decodeURIComponent(ligacao.getAttribute('href').slice(1));
        const alvo = id && document.getElementById(id);
        if (!alvo || !resolucao.contains(alvo)) return;
        evento.preventDefault();
        if (resolucao.hidden) mostrar(true);
        requestAnimationFrame(() => irPara(alvo, ligacao.classList.contains('ref-lancamento')));
    });

    // Endereço aberto já com uma secção da resolução (ex.: ...#razao)
    if (location.hash) {
        const alvo = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (alvo && resolucao.contains(alvo)) {
            mostrar(true);
            requestAnimationFrame(() => irPara(alvo, /-lancamento-\d+$/.test(alvo.id)));
        }
    }
})();
