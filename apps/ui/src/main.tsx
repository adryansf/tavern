import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./lib/theme"; // aplica as cores salvas antes do primeiro desenho
import "./lib/navCollapse"; // idem para o menu lateral recolhido
import App from "./App";
import { AuthGate } from "./components/AuthGate";
import { SheetProvider } from "./lib/sheet";
import { setRendererDiagnostics } from "./lib/diagnostics";

async function start() {
  const privacy = await window.tavern?.privacy?.get().catch(() => null);
  await setRendererDiagnostics(Boolean(privacy?.diagnosticsAvailable && privacy.choices.diagnostics)).catch(() => undefined);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <AuthGate>
        <SheetProvider>
          <App />
        </SheetProvider>
      </AuthGate>
    </StrictMode>,
  );
}

void start();
