import { useState, type FormEvent } from 'react';
import { AlertTriangle, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import {
  activeFirebaseProjectId,
  invalidFirebaseConfigReasons,
  isFirebaseConfigured,
  missingFirebaseConfigKeys,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase';

interface LoginViewProps {
  isAuthenticated?: boolean;
  currentEmail?: string | null;
  emailVerified?: boolean;
  onLogout?: () => void;
  onLoginSuccess?: () => void;
}

function formatFirebaseAuthError(err: unknown): string {
  if (err && typeof err === 'object') {
    const firebaseErr = err as { code?: string; message?: string };
    const code = firebaseErr.code || '';
    const baseMsg = firebaseErr.message || String(err);

    if (code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key' || code === 'auth/invalid-api-key') {
      return `API Key Firebase tidak valid (${code}). Pastikan nilai VITE_FIREBASE_API_KEY berasal langsung dari Firebase Console project Mnsyr Boot (> Project Settings > Your apps > Web app), tanpa tanda kutip atau spasi, dan Identity Toolkit API aktif pada project "${activeFirebaseProjectId || 'belum diatur'}".`;
    }
    if (code === 'auth/operation-not-allowed' || code === 'auth/unauthorized-domain') {
      return `${baseMsg} (${code}) — Project Firebase aktif: "${activeFirebaseProjectId || 'belum diatur'}".`;
    }
    if (code) {
      return `${baseMsg} (${code})`;
    }
    return baseMsg;
  }
  return String(err || 'Gagal melakukan autentikasi.');
}

export function LoginView({
  isAuthenticated = false,
  currentEmail,
  emailVerified,
  onLogout,
  onLoginSuccess,
}: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isFirebaseConfigured) {
      setErrorMsg(
        'Konfigurasi Firebase project Mnsyr Boot belum lengkap atau belum valid. Periksa peringatan konfigurasi di atas.',
      );
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('Email dan kata sandi wajib diisi.');
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setErrorMsg('Kata sandi minimal harus 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(email.trim(), password, displayName.trim());
      } else {
        await signInWithEmail(email.trim(), password);
      }
      onLoginSuccess?.();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    if (!isFirebaseConfigured) {
      setErrorMsg(
        'Konfigurasi Firebase project Mnsyr Boot belum lengkap atau belum valid. Periksa peringatan konfigurasi di atas.',
      );
      return;
    }

    setLoading(true);
    try {
      await signInWithGoogle();
      onLoginSuccess?.();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  if (isAuthenticated && currentEmail) {
    return (
      <div className="max-w-2xl space-y-6">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-zinc-950">Sesi Administrator Aktif</h2>
              <p className="text-sm text-zinc-600">
                Halaman admin MANSYR BOT terlindungi oleh Firebase Authentication ({activeFirebaseProjectId}).
              </p>
            </div>
            <ShieldCheck className="w-6 h-6 text-violet-600 shrink-0" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-100">
            <div>
              <p className="text-xs text-zinc-500">Email Admin</p>
              <p className="text-sm font-medium text-zinc-950 mt-1 break-all">{currentEmail}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Status Verifikasi Email</p>
              <p className="text-sm font-medium text-zinc-950 mt-1">
                {emailVerified ? 'Terverifikasi' : 'Belum Terverifikasi'}
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium transition-colors"
              >
                Keluar dari Akun Admin
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#7C3AED" />
              <path
                d="M9 22V10L16 17L23 10V22"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display text-lg font-bold tracking-tight text-zinc-950">
              MANSYR BOT
            </span>
          </div>
          <h1 className="text-2xl font-semibold text-zinc-950 pt-2">
            {mode === 'login' ? 'Login Panel Admin' : 'Daftar Akun Admin'}
          </h1>
          <p className="text-sm text-zinc-600">
            {mode === 'login'
              ? 'Masuk untuk mengelola koneksi WhatsApp Cloud API, konfigurasi bot, dan riwayat pesan.'
              : 'Buat akun administrator baru pada Firebase Authentication project Mnsyr Boot.'}
          </p>
        </div>

        <div className="grid grid-cols-2 p-1 bg-zinc-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`py-2 text-xs font-medium rounded-md transition-colors ${
              mode === 'login' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`py-2 text-xs font-medium rounded-md transition-colors ${
              mode === 'register'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Register
          </button>
        </div>

        {!isFirebaseConfigured && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2 leading-relaxed"
          >
            <div className="flex items-center gap-2 font-semibold text-amber-950">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>Konfigurasi Firebase Project Mnsyr Boot Belum Siap</span>
            </div>

            {missingFirebaseConfigKeys.length > 0 && (
              <>
                <p>Variabel berikut belum terbaca di environment aplikasi:</p>
                <ul className="list-disc pl-4 font-mono text-[11px] space-y-0.5 text-amber-950">
                  {missingFirebaseConfigKeys.map((envKey) => (
                    <li key={envKey}>{envKey}</li>
                  ))}
                </ul>
              </>
            )}

            {invalidFirebaseConfigReasons.length > 0 && (
              <ul className="list-disc pl-4 space-y-1 text-amber-950">
                {invalidFirebaseConfigReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}

            <p className="text-[11px] text-amber-800 pt-1">
              Tambahkan atau perbaiki variabel di menu <strong>Secrets</strong> AI Studio lalu muat ulang aplikasi.
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 break-words"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="reg-name" className="block text-sm font-medium text-zinc-800">
                Nama Admin
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nama lengkap admin"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-violet-600"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-sm font-medium text-zinc-800">
              Email Admin
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@domainanda.com"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-violet-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-sm font-medium text-zinc-800">
              Kata Sandi
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-violet-600"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor="reg-password-confirm" className="block text-sm font-medium text-zinc-800">
                Konfirmasi Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reg-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-violet-600"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !isFirebaseConfigured}
            className="w-full py-2.5 px-4 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {loading
              ? 'Memproses...'
              : mode === 'login'
                ? 'Masuk dengan Email'
                : 'Buat Akun Admin'}
          </button>
        </form>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-zinc-200 w-full" />
          <span className="bg-white px-3 text-xs text-zinc-500 shrink-0">atau</span>
          <div className="border-t border-zinc-200 w-full" />
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading || !isFirebaseConfigured}
          className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
        >
          <KeyRound className="w-4 h-4" />
          <span>Masuk dengan Google</span>
        </button>
      </div>
    </div>
  );
}
