// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyD87LxpfecH1pgb9pJsAnvnHuiifJH-BpU",
  authDomain: "miromi-group-a5c9c.firebaseapp.com",
  projectId: "miromi-group-a5c9c",
  storageBucket: "miromi-group-a5c9c.firebasestorage.app",
  messagingSenderId: "163428893853",
  appId: "1:163428893853:web:82010b4b3155a396574074",
  measurementId: "G-5QFZ3L4WKN"
};
export const USE_FIREBASE_EMAIL_AUTH = true;
export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "AIzaSyD87LxpfecH1pgb9pJsAnvnHuiifJH-BpU" &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== "miromi-group-a5c9c"
  );
}
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
