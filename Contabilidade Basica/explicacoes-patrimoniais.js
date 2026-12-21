/* =========================================================
   EIContabilidade — Explicações dos elementos patrimoniais
   Fonte: documento ELEMENTOS_PATRIMONIAIS.docx
   Cada explicação existe UMA só vez aqui. As páginas de
   Classificação Patrimonial ligam cada linha à explicação
   através do atributo  data-explicacao-id  do botão do n.º.
   Para corrigir um texto, edita-o só neste ficheiro.
   ========================================================= */
(() => {
    const EXPLICACOES = {
        "1": "<p>Trata-se do dinheiro físico (notas e moedas em Meticais) guardado no cofre da empresa para pagamentos imediatos. Por ter existência material e poder de compra imediato controlado pela empresa, é um <strong>Bem</strong> e integra o <strong>Activo</strong> (corrente), pois contribui directamente para os fluxos de caixa. No plano de contas (tanto no PGC-NIRF como no PGC-PE), a conta principal 1.1 Caixa destina-se exactamente a registar os valores em numerário e em cheque, não possuindo subcontas oficiais no quadro detalhado.</p>",
        "2": "<p>Representa notas ou moedas estrangeiras (1.000 USD) na posse física da empresa. Tal como o numerário nacional, é um <strong>Bem</strong> controlado pela entidade com liquidez imediata, qualificando-se como <strong>Activo</strong>. Segundo os normativos moçambicanos, as transacções e saldos em moeda estrangeira devem ser registados na moeda funcional (Meticais), aplicando a taxa de câmbio à vista e actualizando esse item monetário pela taxa de fecho na data do Balanço. O enquadramento faz-se igualmente na conta 1.1 Caixa, sem subconta oficial prevista no plano.</p>",
        "3": "<p>Corresponde a cheques recebidos de clientes que ainda se encontram na posse física da empresa, aguardando depósito bancário. Embora um cheque represente uma ordem de pagamento sobre um banco, o normativo moçambicano trata os cheques em carteira como instrumentos de pagamento imediatos na posse da entidade (classificados na tabela como <strong>Bem</strong> e <strong>Activo</strong>). De acordo com a movimentação prevista para a Classe 1 no PGC-PE e no quadro do PGC-NIRF, a conta 1.1 Caixa contabiliza tanto o numerário como os valores em cheque antes de serem depositados em 1.2 Bancos.</p>",
        "4": "<p>Representa os saldos depositados em contas bancárias movimentáveis à vista nos bancos ABSA, Millennium bim e BPC. Ao contrário do dinheiro guardado no cofre, o dinheiro entregue ao banco confere à empresa um <strong>Direito</strong> contratual de exigir ou movimentar esses fundos a qualquer momento, satisfazendo a definição de <strong>Activo</strong> (meio financeiro líquido). Enquadra-se na conta principal 1.2 Bancos — que reúne os meios de pagamento movimentados através de contas bancárias — e, dentro desta, na subconta 1.2.1 Depósitos à ordem, por estar disponível de imediato (distinguindo-se dos depósitos com pré-aviso em 1.2.2 e a prazo em 1.2.3).</p>",
        "5": "<p>Os Bilhetes do Tesouro com maturidade de 3 meses são títulos de dívida pública de curto prazo adquiridos pela empresa, que lhe conferem o <strong>Direito</strong> contratual de receber o capital e o respectivo retorno financeiro na data do vencimento. Por serem investimentos de muito curto prazo, de grande liquidez, prontamente convertíveis em caixa e com risco insignificante de variação de valor, qualificam-se no PGC-NIRF como equivalentes de caixa e integram o <strong>Activo</strong>. O código 1.3 Outros instrumentos financeiros existe exclusivamente no <strong>PGC-NIRF</strong> (no PGC-PE, a Classe 1 limita-se a 1.1 e 1.2, incluindo aplicações de tesouraria de curto prazo e disponibilidade imediata em 1.2). A ausência de subconta reflecte o uso da conta principal sem desdobramento específico neste quadro.</p>",
        "6": "<p>Trata-se de bens adquiridos pela empresa com o objectivo exclusivo de revenda no decurso normal do negócio, sem qualquer transformação industrial. Por serem recursos materiais controlados pela entidade, dos quais se espera a entrada de benefícios económicos através da venda, classificam-se como Bens e integram o Activo corrente (Inventários).</p><p>Enquadram-se na conta principal 2.2 Mercadorias (Classe 2 — Inventários e activos biológicos). O desdobramento para a subconta 2.2.3 Mercadorias em armazém — permitido pelo PGC para adaptação das contas às necessidades da empresa (e sendo uma subconta comumente adoptada por leccionadores) — identifica com precisão os artigos disponíveis no armazém para venda.</p>",
        "7": "<p>Representa uma participação permanente detida pela empresa no capital social de outra sociedade por quotas. Essa participação confere um conjunto de <strong>Direitos</strong> patrimoniais e sociais (como o direito a receber lucros atribuídos e a participar nas decisões da participada), constituindo um <strong>Activo</strong> não corrente de natureza financeira. Enquadra-se na conta 3.1 Investimentos financeiros (Classe 3 — Investimentos de capital). A coluna de subconta aparece vazia (—) porque o elemento não indica a percentagem de participação nem o grau de controlo ou influência significativa exercida sobre a Hi-dish, Lda., informação necessária para escolher entre investimentos em subsidiárias (3.1.1), associadas (3.1.2) ou outros investimentos financeiros.</p>",
        "8": "<p>É um equipamento físico adquirido para apoiar a actividade comercial e o controlo de caixa da empresa de forma continuada (por mais de um ano), e não para ser revendido. Trata-se de um <strong>Bem</strong> que satisfaz os critérios de <strong>Activo</strong> tangível. A conta principal é 3.2 Activos tangíveis (bens corpóreos destinados à actividade operacional de carácter permanente) e a subconta 3.2.3 Mobiliário e equipamento administrativo social acolhe os equipamentos utilizados nos serviços administrativos e de apoio comercial.</p>",
        "9": "<p>Corresponde a equipamento informático físico utilizado no trabalho diário da empresa por um período superior a um ano. É um <strong>Bem</strong> corpóreo controlado pela entidade e reconhecido como <strong>Activo</strong> não corrente. No PGC-NIRF e no PGC-PE, este hardware (bem como o sistema operativo indispensável ao seu funcionamento) é enquadrado em 3.2 Activos tangíveis, especificamente na subconta 3.2.3 Mobiliário e equipamento administrativo social, ao passo que software autónomo não integrante do equipamento seria tratado como activo intangível (3.3).</p>",
        "10": "<p>Reúne secretárias, cadeiras, armários e outros móveis utilizados na instalação e funcionamento dos escritórios da empresa. Sendo bens físicos destinados ao uso duradouro na actividade administrativa, classificam-se como <strong>Bens</strong> e integram o <strong>Activo</strong> permanente. Tal como os equipamentos informáticos, são registados na conta principal 3.2 Activos tangíveis e na subconta 3.2.3 Mobiliário e equipamento administrativo social.</p>",
        "11": "<p>Refere-se a veículos automóveis propriedade da empresa e afectos à sua actividade operacional — transporte de trabalhadores e deslocações comerciais do vendedor — com utilização prevista superior a um ano. Por serem bens materiais controlados pela empresa para uso operacional e não para revenda, constituem <strong>Bens</strong> e <strong>Activo</strong> não corrente. Integram a conta 3.2 Activos tangíveis, mas na subconta específica 3.2.4 Equipamento de transporte, que isola os meios de transporte do restante mobiliário ou equipamento administrativo.</p>",
        "12": "<p>São embalagens comerciais retornáveis destinadas a acondicionar e transportar os produtos da empresa de forma repetida e continuada, regressando posteriormente à posse da empresa. Por terem vida útil superior a um ano e não se destinarem a ser vendidas nem consumidas numa única operação (como aconteceria com embalagens descartáveis da Classe 2), são <strong>Bens</strong> de uso duradouro reconhecidos no <strong>Activo</strong> não corrente. Enquadram-se em 3.2 Activos tangíveis, na subconta 3.2.5 Taras e vasilhame, prevista precisamente para objectos de acondicionamento retornáveis de utilização continuada.</p>",
        "13": "<p>Este elemento ilustra o princípio contabilístico da <strong>substância sobre a forma</strong>, acolhido tanto pelo PGC-NIRF como pelo PGC-PE. Embora, do ponto de vista jurídico, a propriedade legal da viatura ainda pertença à locadora durante o contrato, numa <strong>locação financeira</strong> o locatário (a empresa) recebe substancialmente todos os riscos e vantagens do uso do bem durante a maior parte da sua vida útil, assumindo em troca a obrigação de pagar as rendas contratuais.</p><p>Por essa razão, a operação origina simultaneamente dois efeitos patrimoniais:</p><ul><li><strong>Lado do Activo (Bens):</strong> a viatura é controlada pela empresa e utilizada na sua actividade, sendo reconhecida na conta 3.2 Activos tangíveis, subconta 3.2.4 Equipamento de transporte;</li><li><strong>Lado do Passivo (Obrigações):</strong> a responsabilidade contratual pelas rendas futuras a pagar à locadora constitui uma obrigação presente, registada em 4.6 Outros credores, subconta 4.6.1.4 Fornecedores de investimentos de capital – Locação Financeira.</li></ul>",
        "14": "<p>Corresponde ao valor pago a terceiros para adquirir o direito à ocupação e exploração de um estabelecimento comercial já existente. Por se tratar de um direito adquirido com valor mensurável e do qual se esperam benefícios económicos futuros, sem substância física, classifica-se como <strong>Direito</strong> e <strong>Activo</strong> intangível (3.3 Activos intangíveis). A subconta 3.3.3 reflecte directamente a nomenclatura do <strong>PGC-PE</strong>, onde o código 3.3.3 se designa <em>Trespasse</em>. No <strong>PGC-NIRF</strong>, esse mesmo código 3.3.3 corresponde a <em>Goodwill</em> (apenas reconhecido em concentrações de actividades empresariais), neste caso, o enquadramento mais rigoroso é 3.3.2 Propriedade industrial e outros direitos. É importante ter em conta a dimensão da empresa, NIRF (para médias e grandes empresas) ou PE (para pequenas empresas).</p>",
        "15": "<p>Representa uma marca comercial adquirida a terceiros pelo seu custo de aquisição. O normativo moçambicano proíbe o reconhecimento de marcas geradas internamente pela própria empresa (por não ser possível separar o seu custo do desenvolvimento global do negócio), mas permite reconhecer marcas <strong>adquiridas separadamente</strong>, porque são identificáveis, têm controlo legal, custo fiável e probabilidade de gerar benefícios económicos futuros. Classifica-se como <strong>Direito</strong> e <strong>Activo</strong> não corrente, na conta 3.3 Activos intangíveis, subconta 3.3.2 Propriedade industrial e outros direitos (que inclui patentes, marcas, alvarás e licenças).</p>",
        "16": "<p>Corresponde aos encargos legais, notariais e administrativos suportados na constituição jurídica da empresa. No <strong>PGC-NIRF</strong>, os dispêndios com actividades de arranque e estabelecimento legal não criam nenhum recurso separável nem asseguram benefícios futuros reconhecíveis como activo; por isso, devem ser reconhecidos imediatamente como <strong>gasto</strong> no período em que ocorrem. Como a tabela assinala apenas elementos de Balanço (Bens, Direitos, Obrigações, Activo, Passivo), todas essas colunas ficam em branco. Enquadra-se na conta 6.3 Fornecimentos e serviços de terceiros, subconta 6.3.2.3.1 Contencioso e notariado. No <strong>PGC-PE</strong>, pelo contrário, o quadro detalhado mantém a subconta 3.3.4 Encargos de constituição ou de expansão dentro de 3.3 Activos intangíveis. No âmbito geral, utilizamos a regra do PGC-NIRF para efeitos didáticos.</p>",
        "17": "<p>Representa os valores a receber de clientes resultantes de vendas de bens ou serviços efectuadas a prazo no decurso normal da actividade comercial. Como confere à empresa o poder contratual de exigir o pagamento dessas facturas no futuro, é um <strong>Direito</strong> e integra o <strong>Activo</strong> (corrente), assumindo que a cobrança é provável. Enquadra-se na conta 4.1 Clientes (Classe 4) e na subconta 4.1.1 Clientes c/c (conta corrente), por se tratar de créditos comerciais correntes ainda não representados por títulos como letras (4.1.2) nem em cobrança duvidosa (4.1.8).</p>",
        "18": "<p>Trata-se de um valor que a trabalhadora Tafikanandy deve à empresa (por exemplo, um adiantamento salarial ou valor a descontar posteriormente). Embora seja um crédito a receber, não resulta de uma venda comercial a cliente, pelo que não deve entrar em 4.1 Clientes. Constitui um <strong>Direito</strong> da empresa sobre uma funcionária, integrando o <strong>Activo</strong> corrente na conta 4.5 Outros devedores e na subconta 4.5.1 Pessoal. Não se detalhando se é especificamente um adiantamento (4.5.1.2) ou outra operação com trabalhadores (4.5.1.9), o enquadramento ao nível 4.5.1 é o mais apropriado.</p>",
        "19": "<p>Representa um empréstimo de curto prazo (60 dias) concedido pela empresa a um dos seus sócios. Pelo princípio da entidade, a sociedade e os seus sócios têm patrimónios distintos: quando a empresa empresta dinheiro ao sócio, nasce para ela o <strong>Direito</strong> de receber esse montante no vencimento, tratando-se de um <strong>Activo</strong> corrente. Enquadra-se em 4.5 Outros devedores, na subconta 4.5.4 Devedores – sócios, accionistas ou proprietários (existindo ao 4.º grau a subconta específica 4.5.4.1 Empréstimos concedidos), distinguindo-se das dívidas da empresa para com os sócios, que vão para 4.6.7.</p>",
        "20": "<p>O IVA a recuperar surge quando, no apuramento periódico do Imposto sobre o Valor Acrescentado, o IVA dedutível suportado nas compras excede o IVA liquidado nas vendas, gerando um crédito fiscal a favor da empresa. Como representa o <strong>Direito</strong> de abater esse saldo em períodos fiscais seguintes ou pedir o respectivo reembolso ao Estado, integra o <strong>Activo</strong>. Enquadra-se na conta principal 4.4 Estado (que concentra todas as relações fiscais activas e passivas com o Estado e a Segurança Social), sendo a subconta específica 4.4.3.8 IVA a recuperar.</p>",
        "21": "<p>Refere-se aos valores que a empresa deve pagar aos seus fornecedores por compras a prazo de mercadorias destinadas à actividade comercial. Por constituir uma dívida exigível resultante de entregas já recebidas, é uma <strong>Obrigação</strong> presente reconhecida no <strong>Passivo</strong> (corrente). Enquadra-se na conta 4.2 Fornecedores, reservada exclusivamente às operações com vendedores de inventários e serviços correntes. A coluna de subconta mantém-se sem indicação (—) porque o enunciado do item não especifica se a dívida se encontra em conta corrente (4.2.1) ou titulada por letras a pagar (4.2.2).</p>",
        "22": "<p>Trata-se de dívidas resultantes da aquisição a crédito de bens duradouros de investimento — uma viatura (activo tangível) e a marca M (activo intangível) — e não de mercadorias para revenda. É uma <strong>Obrigação</strong> presente perante terceiros que integra o <strong>Passivo</strong>. Para separar o financiamento corrente de stocks das dívidas ligadas a investimentos de capital, o plano de contas determina que estes credores não vão para 4.2 Fornecedores, mas para 4.6 Outros credores, na subconta 4.6.1 Fornecedores de investimentos de capital.</p>",
        "23": "<p>Representa financiamentos obtidos junto de instituições bancárias (BCI, BIP e ABSA) com prazos de reembolso de 3 e 10 anos. A contracção do empréstimo origina uma <strong>Obrigação</strong> presente de devolver o capital ao banco na data acordada, pelo que constitui um <strong>Passivo</strong> (não corrente na parcela vencível para além de 12 meses, e corrente na eventual parcela com vencimento dentro de um ano). Enquadra-se em 4.3 Empréstimos obtidos, subconta 4.3.1 Empréstimos bancários (correspondendo, no 4.º grau, a 4.3.1.2 de médio e longo prazo).</p>",
        "24": "<p>Corresponde às contribuições devidas ao Instituto Nacional de Segurança Social (INSS), tanto pela parcela retida nos salários dos trabalhadores como pelo encargo da entidade patronal, ainda não entregues aos cofres públicos. É uma <strong>Obrigação</strong> legal perante o Estado que resulta em saída futura de dinheiro, integrando o <strong>Passivo</strong> (corrente). Enquadra-se na conta principal 4.4 Estado com a subconta 4.4.9 Contribuições para o INSS</p>",
        "25": "<p>Reflecte as remunerações líquidas relativas ao trabalho já prestado pelos empregados que ainda não foram pagas na data de referência. Pela base contabilística do acréscimo, o gasto e a respectiva dívida são reconhecidos no período em que o serviço foi prestado, e não apenas quando o pagamento ocorre. Trata-se de uma <strong>Obrigação</strong> presente para com os trabalhadores e órgãos sociais, integrando o <strong>Passivo</strong> (corrente). Regista-se em 4.6 Outros credores, na subconta 4.6.2 Pessoal (que se desdobra no 4.º grau entre órgãos sociais em 4.6.2.1 e trabalhadores em 4.6.2.2).</p>",
        "26": "<p>O capital social traduz a contribuição inicial subscrita pelos sócios ou accionistas para dotar a sociedade de recursos próprios. Não é um <strong>Bem</strong> nem um <strong>Direito</strong> (não se confunde com o dinheiro ou os equipamentos que o realizaram no Activo), nem é uma <strong>Obrigação</strong> exigível como um empréstimo ou dívida a fornecedor (Passivo). Pertence ao <strong>Capital Próprio</strong> — o interesse residual dos titulares sobre o património da empresa —, razão pela qual as colunas de Activo e Passivo permanecem vazias. Enquadra-se na conta 5.1 Capital (Classe 5 — Capital próprio), que não possui subcontas oficiais no normativo.</p>",
        "27": "<p>Representa os resultados positivos gerados em exercícios anteriores que não foram distribuídos aos sócios sob a forma de dividendos ou lucros, permanecendo retidos para reforçar o autofinanciamento da empresa. Tal como o capital social, não constitui um bem físico nem uma dívida exigível a terceiros externos, mas sim uma componente do <strong>Capital Próprio</strong> que aumenta o valor patrimonial pertencente aos sócios. Enquadra-se em 5.9 Resultados transitados (Classe 5 — Capital próprio), conta sem subcontas que acumula os lucros ou prejuízos transferidos de períodos anteriores após deliberação dos sócios.</p>",
        "28": "<p>Embora se trate de um bem físico com elevado valor económico, esta viatura pertence pessoalmente ao Presidente do Conselho de Administração (PCA) e não à sociedade. Segundo os critérios de reconhecimento do <strong>Activo</strong>, o recurso tem de ser <strong>controlado pela entidade</strong> em resultado de acontecimentos passados. Pelo princípio contabilístico da entidade, o património da empresa não se mistura com o património particular dos seus sócios, administradores ou gerentes. Como não pertence à empresa nem está sob o seu controlo contratual (ao contrário da viatura em locação financeira do elemento n.º 13), <strong>não é elemento patrimonial da empresa</strong> e não recebe qualquer código de conta.</p>",
        "29": "<p>A carteira de encomendas reúne pedidos futuros feitos por clientes cujas mercadorias ainda não foram entregues nem faturadas, e pelos quais não houve qualquer recebimento prévio. Para existir um <strong>Activo</strong> (direito a receber de clientes) e um rendimento, tem de ocorrer um <strong>acontecimento passado</strong> — neste caso, a entrega dos bens e a transferência dos riscos e vantagens da propriedade para o comprador. Contratos ainda não executados por nenhuma das partes (contratos executórios) representam expectativas comerciais futuras, mas não geram direitos contabilísticos presentes. Por isso, <strong>não é reconhecida no património</strong> nem tem enquadramento em conta de balanço.</p>",
        "30": "<p>Trata-se de uma estimativa subjectiva do valor de mercado que a reputação ou imagem da marca M terá atingido ao longo do tempo, sem que tenha havido uma transacção de compra que sustente esse valor. O normativo contabilístico (nomeadamente no tratamento dos activos intangíveis no PGC-NIRF) estabelece que marcas ou valores de reputação gerados internamente não podem ser reconhecidos como activos porque o seu valor não pode ser mensurado com fiabilidade de forma separada do desenvolvimento global do negócio; além disso, não é permitida a revalorização de intangíveis que não tenham sido previamente reconhecidos, nem existem mercados activos de itens idênticos para marcas exclusivas. Assim, ao contrário da marca comprada a terceiros (elemento n.º 15), esta estimativa <strong>não é reconhecida como Activo</strong> nem possui conta contabilística.</p>"
};

    const botoes = [...document.querySelectorAll('[data-explicacao-id]')];
    if (!botoes.length) return;

    const hero = document.querySelector('.hero-disciplina');
    const h1 = hero && hero.querySelector('h1');
    const sub = hero && hero.querySelector('p');
    const etiqueta = ((h1 ? h1.textContent : 'Classificação Patrimonial').trim() + ' · ' +
                      (sub ? sub.textContent : '').trim()).toUpperCase();

    const overlay = document.createElement('div');
    overlay.className = 'explicacao-overlay';
    overlay.id = 'explicacao-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
        <section class="explicacao-dialog" role="dialog" aria-modal="true" aria-labelledby="explicacao-titulo">
            <div class="explicacao-topo">
                <div>
                    <span class="explicacao-etiqueta"></span>
                    <h2 id="explicacao-titulo">Explicação do elemento</h2>
                </div>
                <button type="button" class="fechar-explicacao" aria-label="Fechar explicação"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <p class="explicacao-ajuda"></p>
            <div class="explicacao-passos">
                <button type="button" data-passo="-1"><i class="fa-solid fa-arrow-left"></i> Anterior</button>
                <span class="explicacao-contador"></span>
                <button type="button" data-passo="1">Seguinte <i class="fa-solid fa-arrow-right"></i></button>
            </div>
            <div class="explicacao-corpo" id="explicacao-corpo" tabindex="0">
                <article class="explicacao-item"></article>
            </div>
        </section>`;
    document.body.appendChild(overlay);

    overlay.querySelector('.explicacao-etiqueta').textContent = etiqueta;
    const titulo  = overlay.querySelector('#explicacao-titulo');
    const ajuda   = overlay.querySelector('.explicacao-ajuda');
    const corpo   = overlay.querySelector('#explicacao-corpo');
    const artigo  = overlay.querySelector('.explicacao-item');
    const fechar  = overlay.querySelector('.fechar-explicacao');
    const contador = overlay.querySelector('.explicacao-contador');
    const passos  = [...overlay.querySelectorAll('[data-passo]')];
    let atual = 0, ultimoFoco = null;

    function textoElemento(botao) {
        const linha = botao.closest('tr');
        const cel = linha && linha.querySelector('.col-elemento');
        return cel ? cel.textContent.replace(/\s+/g, ' ').trim() : '';
    }

    function mostrar(i) {
        atual = i;
        const b = botoes[i];
        const texto = EXPLICACOES[b.dataset.explicacaoId] || '<p>Explicação indisponível.</p>';
        titulo.textContent = 'Explicação do elemento ' + b.textContent.trim();
        ajuda.textContent = textoElemento(b);
        artigo.innerHTML = texto;
        corpo.scrollTop = 0;
        contador.textContent = (i + 1) + ' de ' + botoes.length;
        passos[0].disabled = i === 0;
        passos[1].disabled = i === botoes.length - 1;
    }

    function abrir(i) {
        ultimoFoco = document.activeElement;
        mostrar(i);
        overlay.classList.add('ativo');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.classList.add('explicacao-aberta');
        fechar.focus();
    }

    function fecharPainel() {
        overlay.classList.remove('ativo');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('explicacao-aberta');
        if (ultimoFoco) ultimoFoco.focus();
    }

    botoes.forEach((b, i) => b.addEventListener('click', () => abrir(i)));
    passos.forEach(p => p.addEventListener('click', () => {
        const novo = atual + Number(p.dataset.passo);
        if (novo >= 0 && novo < botoes.length) mostrar(novo);
    }));
    fechar.addEventListener('click', fecharPainel);
    overlay.addEventListener('click', e => { if (e.target === overlay) fecharPainel(); });
    document.addEventListener('keydown', e => {
        if (!overlay.classList.contains('ativo')) return;
        if (e.key === 'Escape') fecharPainel();
        if (e.key === 'ArrowLeft' && atual > 0) mostrar(atual - 1);
        if (e.key === 'ArrowRight' && atual < botoes.length - 1) mostrar(atual + 1);
    });
})();
