import React, { useState } from 'react';
import { EmailAuthProvider, linkWithCredential, sendPasswordResetEmail } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { auth } from '../firebase';

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

interface LinkPasswordModalProps {
  user: User;
  onClose: () => void;
  onLinked: (updatedUser: User) => void;
}

export function LinkPasswordModal({ user, onClose, onLinked }: LinkPasswordModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [needsRecentLogin, setNeedsRecentLogin] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const userEmail = user.email ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!userEmail) {
      setError('Tu cuenta no tiene un correo electrónico asociado.');
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      setError(
        `La contraseña o PIN debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres.`
      );
      return;
    }

    if (password !== confirmPassword) {
      setError('Las contraseñas o PIN no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const credential = EmailAuthProvider.credential(userEmail, password);
      const result = await linkWithCredential(user, credential);
      try {
        await result.user.reload();
      } catch {
        // Keep linked user object even if reload fails transiently.
      }
      const updated = auth.currentUser ?? result.user;
      setPassword('');
      setConfirmPassword('');
      setSuccess('Contraseña vinculada correctamente. Ya puedes entrar con tu correo y esta clave.');
      onLinked(updated);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';

      if (code === 'auth/provider-already-linked') {
        try {
          await user.reload();
        } catch {
          // Ignore reload failure
        }
        setSuccess('Tu cuenta ya tiene una contraseña vinculada.');
        onLinked(auth.currentUser ?? user);
      } else if (code === 'auth/requires-recent-login') {
        setNeedsRecentLogin(true);
        setError(
          'Por seguridad, tu sesión actual es antigua para crear la clave directamente. Usa el botón de abajo para recibir un enlace por correo y establecer tu contraseña.'
        );
      } else if (code === 'auth/weak-password') {
        setError('La contraseña o PIN debe tener al menos 6 caracteres.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication.'
        );
      } else if (code === 'auth/email-already-in-use' || code === 'auth/credential-already-in-use') {
        setError(
          'Este correo ya tiene una credencial de contraseña asociada. Usa "Reestablecer contraseña" desde el inicio de sesión si no la recuerdas.'
        );
      } else if (code === 'auth/network-request-failed') {
        setError(
          'Sin conexión con el servidor de acceso (auth/network-request-failed). Revisa tu internet e inténtalo de nuevo.'
        );
      } else {
        setError(
          code
            ? `No se pudo crear la contraseña (${code}).`
            : 'No se pudo crear la contraseña. Inténtalo de nuevo.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!userEmail) return;
    setError('');
    setSuccess('');
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, userEmail);
      setSuccess(
        `Enviamos un enlace a ${userEmail} para que puedas crear tu contraseña y entrar sin Google.`
      );
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/network-request-failed') {
        setError('Sin conexión para enviar el correo. Revisa tu internet e inténtalo de nuevo.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication.'
        );
      } else {
        setError(
          code
            ? `No se pudo enviar el enlace (${code}).`
            : 'No se pudo enviar el enlace de recuperación.'
        );
      }
    } finally {
      setSendingReset(false);
    }
  };

  const hasSuccessOnly = Boolean(success) && !error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-password-title"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 id="link-password-title" className="text-base font-bold text-slate-900">
                Crear contraseña o PIN
              </h2>
              <p className="text-xs text-slate-500 truncate max-w-[210px]">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Agrega una contraseña o PIN a tu cuenta actual para volver a entrar con tu correo y
          conservar todos tus datos sin depender de Google.
        </p>

        {!hasSuccessOnly ? (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="link-new-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Nueva contraseña o PIN
              </label>
              <div className="relative">
                <input
                  id="link-new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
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

            <div className="space-y-1.5">
              <label
                htmlFor="link-confirm-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Confirmar contraseña o PIN
              </label>
              <input
                id="link-confirm-password"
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

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Guardando...' : 'Guardar contraseña'}
              </button>

              {needsRecentLogin && (
                <button
                  type="button"
                  onClick={() => void handleSendResetEmail()}
                  disabled={sendingReset}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-xl border border-teal-700 bg-teal-50 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {sendingReset && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {sendingReset ? 'Enviando enlace...' : 'Enviar enlace por correo'}
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-3 text-xs text-teal-900"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
              <span>{success}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
