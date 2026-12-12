import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutFirebase,
} from '../firebase.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'kaizura01@gmail.com';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isCloudAdmin: boolean;
  checkingAdmin: boolean;
  connectCloudAdmin: () => Promise<{ ok: boolean; error?: string }>;
  disconnectCloudAdmin: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isCloudAdmin, setIsCloudAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsCloudAdmin(false);
        setAuthReady(true);
        return;
      }

      setCheckingAdmin(true);
      try {
        if (nextUser.emailVerified && nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
          setIsCloudAdmin(true);
        } else if (nextUser.emailVerified) {
          const adminDoc = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsCloudAdmin(adminDoc.exists());
        } else {
          setIsCloudAdmin(false);
        }
      } catch {
        setIsCloudAdmin(false);
      } finally {
        setCheckingAdmin(false);
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  async function connectCloudAdmin(): Promise<{ ok: boolean; error?: string }> {
    try {
      const cred = await signInWithGoogle();
      const signedUser = cred.user;
      if (!signedUser.emailVerified) {
        await signOutFirebase();
        return { ok: false, error: 'Email akun Google belum terverifikasi.' };
      }

      if (signedUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        setIsCloudAdmin(true);
        return { ok: true };
      }

      const path = `admins/${signedUser.uid}`;
      try {
        const snap = await getDoc(doc(db, 'admins', signedUser.uid));
        if (snap.exists()) {
          setIsCloudAdmin(true);
          return { ok: true };
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, path);
      }

      await signOutFirebase();
      return {
        ok: false,
        error: `Akun ${signedUser.email || 'ini'} belum terdaftar sebagai Admin Cloud (${BOOTSTRAPPED_ADMIN_EMAIL}).`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungkan akun Google.';
      if (message.includes('popup-closed-by-user')) {
        return { ok: false, error: 'Login Google dibatalkan.' };
      }
      return { ok: false, error: message };
    }
  }

  async function disconnectCloudAdmin(): Promise<void> {
    await signOutFirebase();
    setIsCloudAdmin(false);
  }

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isCloudAdmin,
        checkingAdmin,
        connectCloudAdmin,
        disconnectCloudAdmin,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase harus digunakan di dalam FirebaseProvider.');
  }
  return ctx;
}
