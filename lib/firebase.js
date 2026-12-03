import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// ওয়েবের apiKey গোপন কিছু নয়। নিরাপত্তা আসে firestore.rules থেকে।
export const firebaseConfig = {
  apiKey: "AIzaSyDTf8TtCXMqclWq1fEPLkmyEdoMOYgecDM",
  authDomain: "jamiatululoomilislamia.firebaseapp.com",
  projectId: "jamiatululoomilislamia",
  storageBucket: "jamiatululoomilislamia.firebasestorage.app",
  messagingSenderId: "298418997238",
  appId: "1:298418997238:web:026e645fca6e8b770329d7",
  measurementId: "G-0HLRJ4EWV8",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
