import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 15 },
      ignoreUndefinedProperties: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreDb;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Mandatory startup connection probe
export async function testFirestoreConnection(): Promise<void> {
  const probe = () => getDocFromServer(doc(db, 'test', 'connection'));
  try {
    await probe();
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await probe();
      } catch (retryError) {
        const retryMsg =
          retryError instanceof Error ? retryError.message.toLowerCase() : String(retryError).toLowerCase();
        if (retryMsg.includes('the client is offline')) {
          console.error('Firebase client is offline. Please verify firebase-applet-config.json.');
        }
      }
    }
  }
}

testFirestoreConnection();
