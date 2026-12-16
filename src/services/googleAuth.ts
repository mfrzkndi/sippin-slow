import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

function createGoogleProvider(
  loginHint?: string,
  promptMode?: 'none' | 'select_account'
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {};
  if (loginHint) {
    params.login_hint = loginHint;
  }
  if (promptMode) {
    params.prompt = promptMode;
  } else if (!loginHint) {
    params.prompt = 'select_account';
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

let isSigningIn = false;
// Access token is cached strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

export interface SilentReconnectResult {
  accessToken: string | null;
  blockedByPopup: boolean;
  requiresInteraction: boolean;
}

let silentReconnectInFlight: Promise<SilentReconnectResult> | null = null;

export async function trySilentSheetsReconnect(
  loginHint?: string
): Promise<SilentReconnectResult> {
  if (cachedAccessToken && !isAccessTokenExpiringSoon(60_000)) {
    return {
      accessToken: cachedAccessToken,
      blockedByPopup: false,
      requiresInteraction: false,
    };
  }

  if (silentReconnectInFlight) {
    return silentReconnectInFlight;
  }

  silentReconnectInFlight = (async () => {
    try {
      isSigningIn = true;
      const provider = createGoogleProvider(loginHint, 'none');
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        return {
          accessToken: null,
          blockedByPopup: false,
          requiresInteraction: true,
        };
      }
      cachedAccessToken = credential.accessToken;
      cachedTokenExpiresAt = Date.now() + 3300_000;
      return {
        accessToken: cachedAccessToken,
        blockedByPopup: false,
        requiresInteraction: false,
      };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      return {
        accessToken: null,
        blockedByPopup: code === 'auth/popup-blocked',
        requiresInteraction: code !== 'auth/popup-blocked',
      };
    } finally {
      isSigningIn = false;
      silentReconnectInFlight = null;
    }
  })();

  return silentReconnectInFlight;
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onSessionRestored?: (user: User) => void,
  onSignedOut?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenExpiresAt = 0;
        onSessionRestored?.(user);
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      onSignedOut?.();
    }
  });
};

export interface GoogleSignInOptions {
  keepSignedIn?: boolean;
  loginHint?: string;
}

export const googleSignIn = async (
  options?: GoogleSignInOptions
): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    if (options?.keepSignedIn !== undefined) {
      await setPersistence(
        auth,
        options.keepSignedIn
          ? browserLocalPersistence
          : browserSessionPersistence
      );
    }
    const provider = createGoogleProvider(options?.loginHint);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Gagal mendapatkan token akses Google Sheets. Silakan coba masuk kembali.'
      );
    }
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + 3300_000;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const reconnectSheetsWithGesture = async (
  loginHint?: string
): Promise<{ accessToken: string; user: User }> => {
  return googleSignIn({ loginHint });
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const isAccessTokenExpiringSoon = (bufferMs = 180_000): boolean => {
  if (!cachedAccessToken || !cachedTokenExpiresAt) return false;
  return Date.now() >= cachedTokenExpiresAt - bufferMs;
};

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
};
