/**
 * Autenticação do painel sobre o cofre (Vault) do core: a senha do painel é a senha-mestra do cofre.
 *   setup   cofre não inicializado: o painel pede para criar a senha (`vault.initialize`).
 *   login   cofre inicializado: o painel pede a senha (`vault.unlock` quando trancado).
 *
 * Toda requisição vem da própria interface do app desktop (IPC), então não há sessão: estar logado é ter o cofre
 * destrancado, e "sair" tranca o cofre.
 *
 * Middleware (`auth.middleware()`): toda rota /api/* (menos /api/auth/* e as públicas) responde
 * 423 {detail:"locked"} com o cofre trancado.
 */
import { json, msgs, now, tx, unlockHeader, VaultError, type Middleware, type Router, type Vault } from "@tavern/core";
import type { Store } from "./store.ts";
import { F, opt, validateBody } from "./api/validate.ts";

export const MIN_PASSWORD = 8;
/** Rotas /api/* que não dependem do cofre. */
export const PUBLIC_API_PATHS = new Set(["/api/sprite-atlas"]);
/** Tentativas de senha erradas permitidas por minuto. */
const MAX_FAILS_PER_MIN = 10;

const m = msgs({
  muitas: { pt: "Muitas tentativas. Aguarde 1 minuto.", en: "Too many attempts. Wait 1 minute.", es: "Demasiados intentos. Espera 1 minuto." },
  jaCriada: { pt: "A senha já foi criada.", en: "The password has already been created.", es: "La contraseña ya fue creada." },
  senhaCurta: {
    pt: "A senha precisa ter pelo menos {n} caracteres.",
    en: "The password must be at least {n} characters long.",
    es: "La contraseña debe tener al menos {n} caracteres.",
  },
  crieSenha: { pt: "Crie a senha primeiro.", en: "Create the password first.", es: "Crea la contraseña primero." },
  senhaIncorreta: { pt: "Senha incorreta.", en: "Wrong password.", es: "Contraseña incorrecta." },
  atualIncorreta: { pt: "A senha atual está incorreta.", en: "The current password is wrong.", es: "La contraseña actual es incorrecta." },
  novaCurta: {
    pt: "A nova senha precisa ter pelo menos {n} caracteres.",
    en: "The new password must be at least {n} characters long.",
    es: "La nueva contraseña debe tener al menos {n} caracteres.",
  },
});
const tooMany = () => json(429, { error: tx(m.muitas) });

export class Auth {
  store: Store;
  vault: Vault;
  _fails: number[] = [];

  constructor(store: Store, vault: Vault) {
    this.store = store;
    this.vault = vault;
  }

  get passwordSet(): boolean {
    return this.vault.status() !== "uninitialized";
  }

  get mode(): "setup" | "login" {
    return this.passwordSet ? "login" : "setup";
  }

  get unlocked(): boolean {
    return this.vault.status() === "unlocked";
  }

  /** Muitas senhas erradas no último minuto. */
  limited(): boolean {
    const t = now();
    this._fails = this._fails.filter((x) => t - x < 60);
    return this._fails.length >= MAX_FAILS_PER_MIN;
  }

  fail(): void {
    this._fails.push(now());
  }

  /** Confere a senha-mestra sem mexer no estado do cofre (o cofre pode já estar destrancado). */
  async verifyPassword(password: string): Promise<boolean> {
    const h = this.vault.storage.loadHeader();
    if (!h) return false;
    try {
      const dek = await unlockHeader(password, h);
      dek.fill(0);
      return true;
    } catch (e) {
      if (e instanceof VaultError) return false;
      throw e;
    }
  }

  status(): Record<string, unknown> {
    return {
      mode: this.mode,
      authenticated: this.mode === "login" && this.unlocked,
      passwordSet: this.passwordSet,
      minPassword: MIN_PASSWORD,
      canRemember: !!this.vault.keeper?.available(),
    };
  }

  /**
   * Portão de /api/*: 423 com o cofre trancado. /api/auth/* e PUBLIC_API_PATHS passam direto.
   * Requisição liberada renova a contagem do auto-lock do cofre.
   */
  middleware(): Middleware {
    return async (req, next) => {
      const p = req.path;
      const norm = p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
      if (!p.startsWith("/api/") || p.startsWith("/api/auth/") || PUBLIC_API_PATHS.has(norm)) return next();
      if (!this.unlocked) return json(423, { detail: "locked" });
      this.vault.touch();
      return next();
    };
  }
}

// ----------------------------------------------------------------- rotas
const SetupIn = { password: F.str({ minLength: 1, maxLength: 256 }), remember: F.bool({ default: false }) };
const LoginIn = { password: F.str({ minLength: 1, maxLength: 256 }), remember: F.bool({ default: false }) };
const ChangeIn = { current: opt(F.str({ maxLength: 256 })), new: F.str({ minLength: 1, maxLength: 256 }) };

export function registerAuthRoutes(router: Router, auth: Auth): void {
  const vault = auth.vault;

  router.get("/api/auth/status", () => auth.status());

  router.post("/api/auth/setup", async (req) => {
    const body = validateBody(req, SetupIn);
    if (auth.mode !== "setup") return json(409, { error: tx(m.jaCriada) });
    if ([...body.password].length < MIN_PASSWORD) {
      return json(400, { error: tx(m.senhaCurta, { n: MIN_PASSWORD }) });
    }
    try {
      await vault.initialize(body.password, { remember: body.remember });
    } catch (e) {
      if (e instanceof VaultError) return json(409, { error: tx(m.jaCriada) });
      throw e;
    }
    return { ok: true };
  });

  router.post("/api/auth/login", async (req) => {
    const body = validateBody(req, LoginIn);
    if (auth.mode !== "login") return json(409, { error: tx(m.crieSenha), mode: auth.mode });
    if (auth.limited()) return tooMany();
    let good = false;
    if (!auth.unlocked) {
      try {
        await vault.unlock(body.password, { remember: body.remember });
        good = true;
      } catch (e) {
        if (!(e instanceof VaultError)) throw e;
      }
    } else {
      good = await auth.verifyPassword(body.password);
    }
    if (!good) {
      auth.fail();
      return json(401, { error: tx(m.senhaIncorreta) });
    }
    return { ok: true };
  });

  router.post("/api/auth/logout", () => {
    vault.lock(); // "sair" tranca o cofre (as conexões seguem vivas)
    return { ok: true };
  });

  router.post("/api/auth/password", async (req) => {
    const body = validateBody(req, ChangeIn);
    if (auth.mode !== "login") return json(409, { error: tx(m.crieSenha), mode: auth.mode });
    if (!auth.unlocked) return json(423, { detail: "locked" });
    if (auth.limited()) return tooMany();
    if (!(body.current && (await auth.verifyPassword(body.current)))) {
      auth.fail();
      return json(403, { error: tx(m.atualIncorreta) });
    }
    if ([...body.new].length < MIN_PASSWORD) {
      return json(400, { error: tx(m.novaCurta, { n: MIN_PASSWORD }) });
    }
    try {
      await vault.changePassword(body.current, body.new);
    } catch (e) {
      if (!(e instanceof VaultError)) throw e;
      auth.fail();
      return json(403, { error: tx(m.atualIncorreta) });
    }
    return { ok: true };
  });
}
