import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, MailCheck } from 'lucide-react';
import { auth } from '../firebase';

type AuthMode = 'login' | 'register' | 'reset';

const MAX_DISPLAY_NAME_LENGTH = 60;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;
const MAX_EMAIL_LENGTH = 160;

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Usuario o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con este correo.';
    case 'auth/weak-password':
      return 'La contraseña o PIN debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    case 'auth/operation-not-allowed':
      return 'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication.';
    case 'auth/user-disabled':
      return 'Esta cuenta ha sido deshabilitada.';
    case 'auth/network-request-failed':
      return 'Sin conexión con el servidor de acceso (auth/network-request-failed). Revisa tu internet o bloqueadores de red.';
    default:
      return code
        ? `No se pudo completar la operación (${code}).`
        : 'No se pudo completar la operación. Inténtalo de nuevo.';
  }
}

interface AuthScreenProps {
  onAuthChange?: (user: User | null) => void;
}

export function AuthScreen({ onAuthChange }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length > MAX_EMAIL_LENGTH || !cleanEmail.includes('@')) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setSuccess(
          'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.'
        );
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'auth/user-not-found') {
          setSuccess(
            'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.'
          );
        } else {
          setError(mapAuthError(err));
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      setError(`La contraseña o PIN debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres.`);
      return;
    }

    if (mode === 'register') {
      const cleanName = displayName.trim();
      if (!cleanName || cleanName.length > MAX_DISPLAY_NAME_LENGTH) {
        setError(`Ingresa un nombre de usuario (máximo ${MAX_DISPLAY_NAME_LENGTH} caracteres).`);
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas o PIN no coinciden.');
        return;
      }

      setSubmitting(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanName });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // User can request another link from the verification screen.
        }
        onAuthChange?.(cred.user);
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Login mode
    setSubmitting(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      onAuthChange?.(cred.user);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">ConcIArge</h1>
          <p className="text-xs text-slate-500">
            {mode === 'login'
              ? 'Iniciar sesión'
              : mode === 'register'
                ? 'Crear usuario'
                : 'Reestablecer contraseña'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-username"
                className="block text-xs font-semibold text-slate-700"
              >
                Nombre de usuario
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="name"
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ej. Recepción Turno A"
                required
                className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
              Usuario (correo electrónico)
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              maxLength={MAX_EMAIL_LENGTH}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@correo.com"
              required
              className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Contraseña o PIN
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres o dígitos"
                  required
                  className="w-full h-11 rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Confirmar contraseña o PIN
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite tu contraseña o PIN"
                required
                className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs text-teal-900"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
              <span>{success}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login'
              ? submitting
                ? 'Entrando...'
                : 'Entrar'
              : mode === 'register'
                ? submitting
                  ? 'Creando...'
                  : 'Crear usuario'
                : submitting
                  ? 'Enviando...'
                  : 'Enviar enlace'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 flex flex-col items-center gap-2 text-xs">
          {mode === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-semibold text-teal-800 hover:text-teal-950 transition-colors cursor-pointer"
              >
                Crear usuario
              </button>
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              >
                Reestablecer contraseña
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="font-semibold text-slate-700 hover:text-slate-950 transition-colors cursor-pointer"
            >
              Volver a iniciar sesión
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface VerifyEmailScreenProps {
  user: User;
  onVerified: (user: User) => void;
  onSignOut: () => void;
}

export function VerifyEmailScreen({ user, onVerified, onSignOut }: VerifyEmailScreenProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleCheckVerified = async () => {
    setError('');
    setNotice('');
    setChecking(true);
    try {
      await user.reload();
      const refreshed = auth.currentUser;
      if (refreshed?.emailVerified) {
        await refreshed.getIdToken(true);
        onVerified(refreshed);
      } else {
        setNotice('Tu correo aún no aparece verificado. Revisa tu bandeja de entrada o spam.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setNotice('');
    setResending(true);
    try {
      await sendEmailVerification(user);
      setNotice('Te enviamos un nuevo enlace de verificación.');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-800 flex items-center justify-center mx-auto">
          <MailCheck className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">Verifica tu correo</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Enviamos un enlace de confirmación a{' '}
            <strong className="text-slate-900">{user.email}</strong>. Ábrelo para activar tu
            acceso al panel.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 text-left"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs text-teal-900 text-left"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
            <span>{notice}</span>
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handleCheckVerified()}
            disabled={checking}
            className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {checking && <Loader2 className="w-4 h-4 animate-spin" />}
            Ya verifiqué mi correo
          </button>

          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resending}
            className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {resending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Reenviar enlace
          </button>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
