import { auth } from "./firebase-config.js";
import { db } from "./firebase-db.js";
import { onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc, updateDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const form = document.getElementById("form-conta");
const mensagem = document.getElementById("mensagem");
const botaoGuardar = document.getElementById("btn-guardar");
const botaoSair = document.getElementById("btn-sair");
const selectInstituicao = document.getElementById("instituicao");
const campoOutra = document.getElementById("campo-outra");
const inputOutra = document.getElementById("instituicao-outra");
const carregando = document.getElementById("carregando");

let utilizador = null;

function mostrar(texto, tipo) {
    mensagem.textContent = texto;
    mensagem.className = "mensagem " + tipo;
}

function atualizarCampoOutra() {
    const outra = selectInstituicao.value === "Outra";
    campoOutra.style.display = outra ? "block" : "none";
    inputOutra.required = outra;
}
selectInstituicao.addEventListener("change", atualizarCampoOutra);

function preencher(dados, user) {
    document.getElementById("nome").value = dados.nome || user.displayName || "";
    document.getElementById("email").value = user.email || dados.email || "";
    document.getElementById("telefone").value = dados.telefone || "";
    document.getElementById("plano").textContent = dados.plano === "pago" ? "Plano pago" : "Plano gratuito";

    const ac = dados.academico || {};
    if (ac.instituicao) {
        const conhecida = [...selectInstituicao.options].some((o) => o.value === ac.instituicao);
        if (conhecida) {
            selectInstituicao.value = ac.instituicao;
        } else {
            selectInstituicao.value = "Outra";
            inputOutra.value = ac.instituicao;
        }
    }
    atualizarCampoOutra();
    if (ac.ano) document.getElementById("ano").value = ac.ano;
    if (ac.regime) document.getElementById("regime").value = ac.regime;
    if (ac.situacao) document.getElementById("situacao").value = ac.situacao;
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "Cadastro/login.html";
        return;
    }
    utilizador = user;

    try {
        const ref = doc(db, "utilizadores", user.uid);
        let snap = await getDoc(ref);
        if (!snap.exists()) {
            // Conta antiga sem documento: cria-o agora
            await setDoc(ref, {
                nome: user.displayName || "",
                email: user.email || "",
                telefone: "",
                plano: "gratuito",
                perfilCompleto: false,
                criadoEm: serverTimestamp()
            });
            snap = await getDoc(ref);
        }
        preencher(snap.data(), user);
    } catch (erro) {
        preencher({}, user);
        mostrar("Não foi possível carregar os teus dados. Tenta recarregar a página.", "erro");
    }

    carregando.style.display = "none";
    form.style.display = "block";
});

form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!utilizador) return;

    const nome = document.getElementById("nome").value.trim();
    const instituicao = selectInstituicao.value === "Outra"
        ? inputOutra.value.trim()
        : selectInstituicao.value;

    botaoGuardar.disabled = true;
    botaoGuardar.textContent = "A guardar...";

    try {
        await updateDoc(doc(db, "utilizadores", utilizador.uid), {
            nome,
            telefone: document.getElementById("telefone").value.trim(),
            academico: {
                instituicao,
                ano: document.getElementById("ano").value,
                regime: document.getElementById("regime").value,
                situacao: document.getElementById("situacao").value
            },
            perfilCompleto: true
        });
        if (nome && nome !== utilizador.displayName) {
            await updateProfile(utilizador, { displayName: nome });
            try { localStorage.setItem("ei_nome", nome); } catch (e) {}
        }
        mostrar("Alterações guardadas.", "sucesso");
    } catch (erro) {
        mostrar("Não foi possível guardar. Tenta novamente.", "erro");
    }

    botaoGuardar.disabled = false;
    botaoGuardar.textContent = "Guardar alterações";
});

botaoSair.addEventListener("click", async () => {
    botaoSair.disabled = true;
    try {
        await signOut(auth);
        try { localStorage.removeItem("ei_nome"); } catch (e) {}
        window.location.href = "index.html";
    } catch (erro) {
        mostrar("Não foi possível sair. Tenta novamente.", "erro");
        botaoSair.disabled = false;
    }
});
