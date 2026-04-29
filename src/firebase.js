import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCBSmouB2oF7wNvLaWuJSvYZVSKMgR8g7U",
  authDomain: "login-eef7f.firebaseapp.com",
  projectId: "login-eef7f",
  storageBucket: "login-eef7f.firebasestorage.app",
  messagingSenderId: "581982030233",
  appId: "1:581982030233:web:11dd5e18efdd8007da2b08",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
