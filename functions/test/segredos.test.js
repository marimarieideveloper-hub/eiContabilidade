'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const IGNORAR = new Set(['node_modules', '.git', 'functions', 'imagens']);

function ficheirosDoSite(dir, lista = []) {
    for (const nome of fs.readdirSync(dir)) {
        if (IGNORAR.has(nome)) continue;
        const caminho = path.join(dir, nome);
        const st = fs.statSync(caminho);
        if (st.isDirectory()) ficheirosDoSite(caminho, lista);
        else if (/\.(html|js|css|json)$/i.test(nome)) lista.push(caminho);
    }
    return lista;
}

test('o código do site (frontend) não contém segredos nem chama a Pagar directamente', () => {
    const proibido = [/sk_(test|live)_/, /sig_(test|live)_/, /whsec_/, /PAGAR_(API_KEY|SIGNING_SECRET|WEBHOOK_SECRET)/, /api\.pagar\.co\.mz/];
    const ficheiros = ficheirosDoSite(RAIZ);
    assert.ok(ficheiros.length > 5, 'devia haver ficheiros do site para verificar');
    for (const f of ficheiros) {
        const texto = fs.readFileSync(f, 'utf8');
        for (const regex of proibido) {
            assert.equal(regex.test(texto), false, `${path.relative(RAIZ, f)} contém ${regex}`);
        }
    }
});

test('o .gitignore protege segredos locais e dependências', () => {
    const gi = fs.readFileSync(path.join(RAIZ, '.gitignore'), 'utf8');
    for (const entrada of ['.secret.local', 'node_modules', '.env']) {
        assert.ok(gi.includes(entrada), `.gitignore devia incluir ${entrada}`);
    }
});

test('o código do backend não tem segredos escritos (só lê de variáveis/segredos do Firebase)', () => {
    const src = path.join(__dirname, '..', 'src');
    for (const nome of fs.readdirSync(src)) {
        const texto = fs.readFileSync(path.join(src, nome), 'utf8');
        assert.equal(/(sk|sig)_(test|live)_[A-Za-z0-9]{6,}/.test(texto), false, nome);
        assert.equal(/whsec_[A-Za-z0-9]{6,}/.test(texto), false, nome);
    }
});
