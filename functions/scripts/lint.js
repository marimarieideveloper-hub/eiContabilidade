'use strict';
// Verificação de sintaxe de todos os ficheiros JS do backend (o projecto é JavaScript simples:
// não há compilação nem typecheck).
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.resolve(__dirname, '..');
const ignorar = new Set(['node_modules']);
let erros = 0;

function percorrer(dir) {
    for (const nome of fs.readdirSync(dir)) {
        if (ignorar.has(nome)) continue;
        const caminho = path.join(dir, nome);
        if (fs.statSync(caminho).isDirectory()) percorrer(caminho);
        else if (nome.endsWith('.js')) {
            try { execFileSync(process.execPath, ['--check', caminho], { stdio: 'pipe' }); }
            catch (e) { erros += 1; console.error('Erro de sintaxe em', path.relative(raiz, caminho)); console.error(String(e.stderr)); }
        }
    }
}
percorrer(raiz);
if (erros) process.exit(1);
console.log('Sintaxe OK');
