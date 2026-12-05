import { auth, db } from "../firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { traduzirErro, mostrarMensagem } from "./auth-comum.js";

const form = document.getElementById("form-perfil");
const mensagem = document.getElementById("mensagem");
const botao = document.getElementById("btn-perfil");
const selectInstituicao = document.getElementById("instituicao");
const campoOutra = document.getElementById("campo-outra");
const inputOutra = document.getElementById("instituicao-outra");

let utilizador = null;

// Só entra quem tem sessão iniciada
onAuthStateChanged(auth, (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    utilizador = user;
});

selectInstituicao.addEventListener("change", () => {
    const outra = selectInstituicao.value === "Outra";
    campoOutra.style.display = outra ? "block" : "none";
    inputOutra.required = outra;
});

form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!utilizador) return;

    const instituicao = selectInstituicao.value === "Outra"
        ? inputOutra.value.trim()
        : selectInstituicao.value;

    botao.disabled = true;
    botao.textContent = "A guardar...";

    try {
        await updateDoc(doc(db, "utilizadores", utilizador.uid), {
            academico: {
                instituicao,
                ano: document.getElementById("ano").value,
                condicao: document.getElementById("condicao").value,
                regime: document.getElementById("regime").value,
                situacao: document.getElementById("situacao").value
            },
            perfilCompleto: true
        });
        window.location.href = "../temas.html";
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
        botao.disabled = false;
        botao.textContent = "Guardar e continuar";
    }
});
