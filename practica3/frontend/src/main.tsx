import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";

import App from "./App";
import "./styles.css";

async function start() {
  const root = createRoot(document.getElementById("root")!);
  root.render(<main className="startup">Conectando La Cripta…</main>);

  try {
    const response = await fetch("/api/config");
    if (!response.ok) {
      throw new Error("No se pudo cargar la configuración de Supabase.");
    }
    const config: { supabaseUrl: string; supabaseAnonKey: string } =
      await response.json();
    const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
    root.render(<App supabase={supabase} />);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al iniciar la aplicación.";
    root.render(
      <main className="startup startup-error">
        <h1>La Cripta no pudo iniciar</h1>
        <p>{message}</p>
        <p>Revisa que el backend esté activo y que Supabase esté configurado.</p>
      </main>,
    );
  }
}

start();
