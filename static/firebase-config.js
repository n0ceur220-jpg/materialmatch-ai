// Firebase settings for accounts and saved projects (used by account.js).
// Where to find them: Firebase console > Project settings > General > Your apps > Web app.
//
// These values are public by design: every Firebase website sends them to the browser.
// What protects the accounts and projects is Firebase itself (passwords never reach us)
// and the Firestore rules in the README (each person can only read and write their own
// projects). Until this is filled in, the site works as before and sign-in says it is
// being set up.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDT6J3vRAaRGc7Ldx0ITjvWHDU4FIqy5w8",
  authDomain: "materialmatch-49a13.firebaseapp.com",
  projectId: "materialmatch-49a13",
  storageBucket: "materialmatch-49a13.firebasestorage.app",
  messagingSenderId: "654084716839",
  appId: "1:654084716839:web:e68efd95d85b1b8b975102",
  // (measurementId left out on purpose: the site uses no Google Analytics)
};
