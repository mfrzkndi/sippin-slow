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

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisClientError {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    hint?: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (err: GisClientError) => void;
  }) => GisTokenClient;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

export type GisErrorCode =
  | 'popup_failed_to_open'
  | 'popup_closed'
  | 'interaction_required'
  | 'access_denied'
  | 'missing_client_id'
  | 'gis_unavailable'
  | 'timeout'
  | 'unknown';

export class GisTokenError extends Error {
  code: GisErrorCode;
  constructor(code: GisErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function createGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  if (loginHint) {
    provider.setCustomParameters({
      login_hint: loginHint,
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
    });
  }
  return provider;
}

let isSigningIn = false;
// Access token is cached strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let gisLoadPromise: Promise<boolean> | null = null;

export function isGisReadySync(): boolean {
  return Boolean(window.google?.accounts?.oauth2?.initTokenClient);
}

export function ensureGisLoaded(timeoutMs = 5000): Promise<boolean> {
  if (isGisReadySync()) return Promise.resolve(true);
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<boolean>((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );

    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
      if (!ok) gisLoadPromise = null;
      resolve(ok);
    };

    const pollTimer = window.setInterval(() => {
      if (isGisReadySync()) finish(true);
    }, 50);

    const timeoutTimer = window.setTimeout(() => {
      finish(isGisReadySync());
    }, timeoutMs);

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (isGisReadySync()) finish(true);
      };
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    } else {
      existingScript.addEventListener(
        'load',
        () => {
          if (isGisReadySync()) finish(true);
        },
        { once: true }
      );
      existingScript.addEventListener('error', () => finish(false), {
        once: true,
      });
    }
  });

  return gisLoadPromise;
}

function mapGisErrorCode(raw?: string): GisErrorCode {
  if (!raw) return 'unknown';
  const normalized = raw.toLowerCase();
  if (normalized === 'popup_failed_to_open') return 'popup_failed_to_open';
  if (normalized === 'popup_closed') return 'popup_closed';
  if (
    normalized === 'interaction_required' ||
    normalized === 'login_required' ||
    normalized === 'consent_required'
  ) {
    return 'interaction_required';
  }
  if (normalized === 'access_denied') return 'access_denied';
  return 'unknown';
}

function invokeGisTokenClientSync(options: {
  clientId: string;
  loginHint?: string;
  prompt: 'none' | '' | 'select_account';
  timeoutMs: number;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    return Promise.reject(
      new GisTokenError('gis_unavailable', 'Google Identity Services belum siap.')
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new GisTokenError(
          'timeout',
          'Permintaan token Google Sheets melebihi batas waktu.'
        )
      );
    }, options.timeoutMs);

    try {
      const client = oauth2.initTokenClient({
        client_id: options.clientId,
        scope: SHEETS_SCOPES.join(' '),
        prompt: options.prompt,
        hint: options.loginHint,
        callback: (response) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);

          if (response.error || !response.access_token) {
            const code = mapGisErrorCode(response.error);
            reject(
              new GisTokenError(
                code,
                response.error_description ||
                  response.error ||
                  'Gagal mendapatkan token akses Google Sheets.'
              )
            );
            return;
          }

          const expiresIn = Math.max(60, Number(response.expires_in) || 3500);
          cachedAccessToken = response.access_token;
          cachedTokenExpiresAt = Date.now() + expiresIn * 1000;
          resolve({ accessToken: response.access_token, expiresIn });
        },
        error_callback: (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          const code = mapGisErrorCode(err?.type);
          reject(
            new GisTokenError(
              code,
              err?.message || 'Jendela otorisasi Google diblokir atau ditutup.'
            )
          );
        },
      });

      client.requestAccessToken({
        prompt: options.prompt,
        hint: options.loginHint,
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(
          new GisTokenError(
            'unknown',
            err instanceof Error
              ? err.message
              : 'Gagal menginisialisasi koneksi Google.'
          )
        );
      }
    }
  });
}

export async function requestGisAccessToken(options?: {
  loginHint?: string;
  prompt?: 'none' | '' | 'select_account';
  timeoutMs?: number;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId) {
    throw new GisTokenError(
      'missing_client_id',
      'OAuth Client ID belum dikonfigurasi.'
    );
  }

  // Execute synchronously if GIS is already loaded so browser user-activation is preserved
  if (isGisReadySync()) {
    return invokeGisTokenClientSync({
      clientId,
      loginHint: options?.loginHint,
      prompt: options?.prompt ?? 'none',
      timeoutMs: options?.timeoutMs ?? 6000,
    });
  }

  const loaded = await ensureGisLoaded(5000);
  if (!loaded) {
    throw new GisTokenError(
      'gis_unavailable',
      'Skrip Google Identity Services tidak tersedia.'
    );
  }

  return invokeGisTokenClientSync({
    clientId,
    loginHint: options?.loginHint,
    prompt: options?.prompt ?? 'none',
    timeoutMs: options?.timeoutMs ?? 6000,
  });
}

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
      const res = await requestGisAccessToken({
        loginHint,
        prompt: 'none',
        timeoutMs: 5500,
      });
      return {
        accessToken: res.accessToken,
        blockedByPopup: false,
        requiresInteraction: false,
      };
    } catch (err) {
      if (err instanceof GisTokenError) {
        return {
          accessToken: null,
          blockedByPopup: err.code === 'popup_failed_to_open',
          requiresInteraction:
            err.code === 'interaction_required' || err.code === 'access_denied',
        };
      }
      return {
        accessToken: null,
        blockedByPopup: false,
        requiresInteraction: false,
      };
    } finally {
      silentReconnectInFlight = null;
    }
  })();

  return silentReconnectInFlight;
}

export function triggerSilentReconnectSync(
  loginHint: string | undefined,
  onResult: (res: SilentReconnectResult) => void
): boolean {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId || !isGisReadySync()) return false;

  invokeGisTokenClientSync({
    clientId,
    loginHint,
    prompt: 'none',
    timeoutMs: 5500,
  })
    .then((res) => {
      onResult({
        accessToken: res.accessToken,
        blockedByPopup: false,
        requiresInteraction: false,
      });
    })
    .catch((err) => {
      if (err instanceof GisTokenError) {
        onResult({
          accessToken: null,
          blockedByPopup: err.code === 'popup_failed_to_open',
          requiresInteraction:
            err.code === 'interaction_required' || err.code === 'access_denied',
        });
      } else {
        onResult({
          accessToken: null,
          blockedByPopup: false,
          requiresInteraction: false,
        });
      }
    });

  return true;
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
): Promise<{ accessToken: string; user?: User }> => {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (clientId && isGisReadySync()) {
    try {
      const res = await invokeGisTokenClientSync({
        clientId,
        loginHint,
        prompt: '',
        timeoutMs: 30000,
      });
      return { accessToken: res.accessToken };
    } catch (err) {
      if (err instanceof GisTokenError && err.code === 'popup_closed') {
        throw new Error('Jendela login Google ditutup sebelum selesai.');
      }
      // Fall back to Firebase signInWithPopup below
    }
  }
  const signed = await googleSignIn({ loginHint });
  return { accessToken: signed.accessToken, user: signed.user };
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
