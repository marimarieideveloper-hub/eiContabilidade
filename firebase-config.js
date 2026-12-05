// Configuração do Firebase (projecto eicontabilidade-web)
// Estas chaves são públicas por desenho: quem protege os dados são as regras do Firestore.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBqQuFRlT9eM24Viq9ivx_imtHXXWhA88U",
    authDomain: "eicontabilidade-web.firebaseapp.com",
    projectId: "eicontabilidade-web",
    storageBucket: "eicontabilidade-web.firebasestorage.app",
    messagingSenderId: "1001558165052",
    appId: "1:1001558165052:web:9bd853bf1b6a1ec6056539"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
