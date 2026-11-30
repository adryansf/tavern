import { Eye, EyeOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { authApi, onVaultLocked, type AuthStatus } from "@/lib/admin";
import { startTelemetry } from "@/lib/telemetry";
import { BrandMark, BrandWordmark } from "@/components/ui";
import { msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  erroInesperado: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  lembrar: { pt: "Lembrar neste computador", en: "Remember on this computer", es: "Recordar en este equipo" },
  lembrarDesc: {
    pt: "Abre sozinho nas próximas vezes, sem pedir a senha mestra.",
    en: "Opens on its own next time, without asking for the master password.",
    es: "Se abre solo las próximas veces, sin pedir la contraseña maestra.",
  },
  minimoErro: {
    pt: "A senha precisa ter pelo menos {n} caracteres.",
    en: "The password must be at least {n} characters long.",
    es: "La contraseña debe tener al menos {n} caracteres.",
  },
  diferentes: { pt: "As senhas não são iguais.", en: "The passwords don't match.", es: "Las contraseñas no coinciden." },
  intro: {
    pt: () => (
      <>
        Olá! Crie a <b className="text-fg">senha mestra</b> do cofre criptografado. Ela protege os tokens das contas e as chaves de notificação, e <b className="text-fg">não pode ser recuperada</b>: se esquecer, será preciso importar as contas de novo.
      </>
    ),
    en: () => (
      <>
        Hi! Create the <b className="text-fg">master password</b> for the encrypted vault. It protects your account tokens and notification keys, and <b className="text-fg">can't be recovered</b>: if you forget it, you'll need to import your accounts again.
      </>
    ),
    es: () => (
      <>
        ¡Hola! Crea la <b className="text-fg">contraseña maestra</b> de la bóveda cifrada. Protege los tokens de las cuentas y las claves de notificación, y <b className="text-fg">no se puede recuperar</b>: si la olvidas, tendrás que importar las cuentas de nuevo.
      </>
    ),
  },
  senhaMestra: { pt: "Senha mestra", en: "Master password", es: "Contraseña maestra" },
  repita: { pt: "Repita a senha mestra", en: "Repeat the master password", es: "Repite la contraseña maestra" },
  criando: { pt: "Criando…", en: "Creating…", es: "Creando…" },
  criar: { pt: "Criar senha mestra e entrar", en: "Create master password and sign in", es: "Crear contraseña maestra e iniciar sesión" },
  minimo: { pt: "Mínimo de {n} caracteres.", en: "At least {n} characters.", es: "Mínimo de {n} caracteres." },
  entrando: { pt: "Entrando…", en: "Signing in…", es: "Iniciando sesión…" },
  entrar: { pt: "Entrar", en: "Sign in", es: "Iniciar sesión" },
  cofreBloqueado: { pt: "Cofre bloqueado", en: "Vault locked", es: "Bóveda bloqueada" },
  mostrarSenha: { pt: "Mostrar senha", en: "Show password", es: "Mostrar contraseña" },
  ocultarSenha: { pt: "Ocultar senha", en: "Hide password", es: "Ocultar contraseña" },
  esqueceuTitulo: { pt: "Esqueceu a senha mestra?", en: "Forgot your master password?", es: "¿Olvidaste la contraseña maestra?" },
  esqueceuTexto: {
    pt: (
      <>
        A senha mestra <b className="text-fg">não pode ser recuperada</b> porque o cofre é criptografado localmente com ela. Para redefinir o cofre, feche o Tavern, apague o arquivo{" "}
        <code className="rounded bg-raised px-1 py-0.5 font-mono text-[11px] text-fg">vault.json</code> (e os dados locais, se quiser começar do zero) na pasta de dados do Tavern e abra o app de novo para criar outra senha e reconectar suas contas. Nada muda no jogo.
      </>
    ),
    en: (
      <>
        The master password <b className="text-fg">cannot be recovered</b> because the vault is encrypted locally with it. To reset the vault, close Tavern, delete the{" "}
        <code className="rounded bg-raised px-1 py-0.5 font-mono text-[11px] text-fg">vault.json</code> file (and local data if starting fresh) in Tavern's data folder, and reopen the app to create a new password and reconnect your accounts. Nothing changes in the game.
      </>
    ),
    es: (
      <>
        La contraseña maestra <b className="text-fg">no se puede recuperar</b> porque la bóveda se cifra localmente con ella. Para restablecer la bóveda, cierra Tavern, elimina el archivo{" "}
        <code className="rounded bg-raised px-1 py-0.5 font-mono text-[11px] text-fg">vault.json</code> (y los datos locales si empiezas de cero) en la carpeta de datos de Tavern y vuelve a abrir la app para crear otra contraseña y reconectar tus cuentas. Nada cambia en el juego.
      </>
    ),
  },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  semConexao: {
    pt: "Não consegui falar com o Tavern. Ele está rodando?",
    en: "Couldn't reach Tavern. Is it running?",
    es: "No pude comunicarme con Tavern. ¿Está en ejecución?",
  },
  tentar: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erroInesperado));

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-4 pb-2">
          <BrandMark className="size-20" />
          <h1>
            <BrandWordmark className="h-7" />
          </h1>
        </div>
        <div className="space-y-4">
        {children}
        </div>
      </div>
    </div>
  );
}

function RememberCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const t = useT();
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {t(m.lembrar)}
        <span className="block text-xs text-mute">{t(m.lembrarDesc)}</span>
      </span>
    </label>
  );
}

function Setup({ status, onDone }: { status: AuthStatus; onDone: () => void }) {
  const t = useT();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < status.minPassword) return setError(t(m.minimoErro, { n: status.minPassword }));
    if (pw !== pw2) return setError(t(m.diferentes));
    setBusy(true);
    setError(null);
    try {
      await authApi.setup(pw, status.canRemember ? remember : undefined);
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  };

  return (
    <Shell>
      <form className="space-y-3" onSubmit={submit}>
        <p className="text-sm text-mute">
          {t(m.intro)}
        </p>
        <label className="block space-y-1.5">
          <span className="label block">{t(m.senhaMestra)}</span>
          <input className="field w-full" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
        </label>
        <label className="block space-y-1.5">
          <span className="label block">{t(m.repita)}</span>
          <input className="field w-full" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
        </label>
        {status.canRemember && <RememberCheck checked={remember} onChange={setRemember} />}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn w-full" data-active="true" type="submit" disabled={busy || !pw || !pw2}>
          {busy ? t(m.criando) : t(m.criar)}
        </button>
        <p className="text-xs text-mute">{t(m.minimo, { n: status.minPassword })}</p>
      </form>
    </Shell>
  );
}

function Login({ status, onDone }: { status: AuthStatus; onDone: () => void }) {
  const t = useT();
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authApi.login(pw, status.canRemember ? remember : undefined);
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  };

  return (
    <Shell>
      <form className="space-y-3" onSubmit={submit}>
        <h2 className="text-center font-display text-lg font-bold text-fg">{t(m.cofreBloqueado)}</h2>
        <label className="block space-y-1.5">
          <span className="label block">{t(m.senhaMestra)}</span>
          <div className="relative">
            <input
              className="field w-full pr-10"
              type={showPw ? "text" : "password"}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? t(m.ocultarSenha) : t(m.mostrarSenha)}
              aria-pressed={showPw}
              className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-mute hover:text-fg"
            >
              {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </label>
        {status.canRemember && <RememberCheck checked={remember} onChange={setRemember} />}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn w-full" data-active="true" type="submit" disabled={busy || !pw}>
          {busy ? t(m.entrando) : t(m.entrar)}
        </button>
        <details className="rounded-well border border-line bg-tile/60 px-3 py-2 text-xs text-mute">
          <summary className="cursor-pointer font-medium text-fg">{t(m.esqueceuTitulo)}</summary>
          <p className="mt-2 leading-relaxed">{t(m.esqueceuTexto)}</p>
        </details>
      </form>
    </Shell>
  );
}

/** Só mostra o painel depois do login (ou da criação da senha, no 1º acesso). */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [st, setSt] = useState<AuthStatus | "loading" | "error">("loading");
  const mock = !!import.meta.env.VITE_MOCK;

  const load = useCallback(() => {
    authApi
      .status()
      .then(setSt)
      .catch(() => setSt("error"));
  }, []);
  useEffect(() => {
    if (!mock) load();
  }, [load, mock]);
  // O cofre trancou com o painel aberto (o núcleo respondeu 423): volta para a tela da senha em vez de ficar parado.
  useEffect(() => {
    if (mock) return;
    return onVaultLocked(() => {
      setSt("loading");
      load();
    });
  }, [load, mock]);

  const ok = mock || (typeof st === "object" && st.mode === "login" && st.authenticated);
  useEffect(() => {
    if (ok) startTelemetry(); // só conecta o WebSocket depois de autenticada
  }, [ok]);

  if (ok) return <>{children}</>;
  if (st === "loading") return <Shell><p className="text-sm text-mute">{t(m.carregando)}</p></Shell>;
  if (st === "error")
    return (
      <Shell>
        <p className="text-sm text-danger">{t(m.semConexao)}</p>
        <button className="btn" onClick={() => { setSt("loading"); load(); }}>
          {t(m.tentar)}
        </button>
      </Shell>
    );
  return st.mode === "setup" ? <Setup status={st} onDone={load} /> : <Login status={st} onDone={load} />;
}
