// Firebase (SDK modular 10.12.2 fijo, desde gstatic).
// Sesión persistente en IndexedDB y SIN caché sin conexión de Firestore (memoria solamente),
// para no dejar datos del hogar sin cifrar en el teléfono.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { initializeAuth, indexedDBLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, memoryLocalCache } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

export const firebaseConfigurado = !Object.values(firebaseConfig).some(v => String(v).includes("PEGAR_AQUI"));

// App con nombre propio ("hogar"): la sesión queda en IndexedDB con la clave firebase:authUser:<apiKey>:hogar,
// separada de cualquier otra app del mismo origen (kouta15-zm.github.io).
export const app = initializeApp(firebaseConfigurado ? firebaseConfig : { ...firebaseConfig, apiKey: "sin-configurar", projectId: "sin-configurar" }, "hogar");
export const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
export const db = initializeFirestore(app, { localCache: memoryLocalCache() });

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
export {
  doc, collection, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, query, where, orderBy, limit,
  serverTimestamp, writeBatch, runTransaction, Timestamp, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
