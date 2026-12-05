// Base de dados (Firestore) — separada do login para as páginas que só precisam de saber quem está ligado
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app } from "./firebase-config.js";

export const db = getFirestore(app);
