// ============================================================
// Miromi Group — Firebase Configuration
// ============================================================

export const firebaseConfig = {
  apiKey: "AIzaSyD87LxpfecH1pgb9pJsAnvnHuiifJH-BpU",
  authDomain: "miromi-group-a5c9c.firebaseapp.com",
  projectId: "miromi-group-a5c9c",
  storageBucket: "miromi-group-a5c9c.firebasestorage.app",
  messagingSenderId: "163428893853",
  appId: "1:163428893853:web:82010b4b3155a396574074",
  measurementId: "G-5QFZ3L4WKN"
};

// false = Admin PIN (default: 1234)
// true  = Firebase Email & Password Login
export const USE_FIREBASE_EMAIL_AUTH = false;

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "YOUR_API_KEY" &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== "YOUR_PROJECT_ID"
  );
}
