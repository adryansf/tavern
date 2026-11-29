let initialized = false;

function scrubEvent(event: unknown): unknown {
  const clean = structuredClone(event) as Record<string, any>;
  delete clean.request;
  delete clean.extra;
  delete clean.logentry;
  delete clean.message;
  delete clean.transaction;
  delete clean.server_name;
  delete clean.modules;
  delete clean.threads;
  clean.breadcrumbs = [];
  clean.tags = { app: "Tavern", process: "renderer" };
  clean.user = clean.user?.id ? { id: clean.user.id } : undefined;
  clean.contexts = {};
  for (const value of clean.exception?.values ?? []) {
    const type = typeof value.type === "string" && /^[A-Za-z0-9_$.-]{1,80}$/.test(value.type) ? value.type : "Error";
    value.type = type;
    value.value = type;
    for (const frame of value.stacktrace?.frames ?? []) {
      const path = typeof frame.filename === "string" ? frame.filename : "";
      frame.filename = path.split(/[\\/]/).filter(Boolean).slice(-2).join("/") || "app";
      delete frame.abs_path;
      delete frame.vars;
      delete frame.pre_context;
      delete frame.post_context;
      delete frame.context_line;
    }
  }
  return clean;
}

/** Enables Sentry's renderer bridge only after the person opted in. */
export async function setRendererDiagnostics(enabled: boolean): Promise<void> {
  if (enabled && !initialized) {
    const Sentry = await import("@sentry/electron/renderer");
    Sentry.init({
      ipcNamespace: "tavern-sentry",
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        stackFrameVariables: false,
        frameContextLines: 0,
      },
      tracesSampleRate: 0,
      maxBreadcrumbs: 0,
      beforeSend: (event) => scrubEvent(event) as typeof event,
    });
    initialized = true;
  } else if (enabled && initialized) {
    const Sentry = await import("@sentry/electron/renderer");
    const client = Sentry.getClient();
    if (client) client.getOptions().enabled = true;
  } else if (!enabled && initialized) {
    const Sentry = await import("@sentry/electron/renderer");
    const client = Sentry.getClient();
    if (client) client.getOptions().enabled = false;
  }
}
