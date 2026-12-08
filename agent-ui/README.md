# La Cripta — interfaz propia de AgentOS

Interfaz de chat responsiva con tema de Halloween, animaciones accesibles, acceso OAuth de Google y conexión al backend AgentOS del proyecto.

## Inicio rápido

1. Crea credenciales OAuth en **Google Cloud Console → APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origins: `http://localhost:3000`
   - Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
2. Copia `.env.local.example` a `.env.local` y completa `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. No los publiques ni los pegues en el chat.
3. Genera un secreto local para `NEXTAUTH_SECRET` con:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

4. Desde la carpeta principal del proyecto, ejecuta `.\iniciar.bat` para abrir el backend y la interfaz.
5. Abre `http://localhost:3000`.

Los valores de `.env.local` permanecen en el servidor y el archivo está excluido de Git. No uses `NEXT_PUBLIC_` para secretos. El acceso es federado con Google: el primer acceso autoriza la cuenta y los siguientes inician sesión con ella; la aplicación no guarda contraseñas. También se puede conversar como invitado. Si publicas la aplicación, recuerda que el modo invitado deja el chat accesible a cualquier visitante y debes proteger el backend AgentOS, limitar el acceso y usar HTTPS. Si la pantalla de consentimiento de Google está en modo de prueba, agrega tu cuenta al listado de usuarios de prueba.

El inicio de sesión muestra únicamente el botón **Continuar con Google**. Si faltan credenciales de OAuth, al pulsarlo aparecerá un aviso para configurarlas. Si falla el proveedor, se mostrará el motivo y la dirección de redirección esperada. Si un servicio ya escucha en su puerto habitual, el lanzador no inicia otra copia. Para evitar los reinicios de Next.js por falta de memoria en modo desarrollo, el lanzador compila y ejecuta la interfaz en modo producción.

## Cómo usa AgentOS la interfaz

- `GET /agents` descubre los agentes y sus modelos.
- `POST /agents/{agent_id}/runs` envía el mensaje como `FormData`, con `stream=true` y el `session_id` actual (vacío para crear una sesión).
- La respuesta es un flujo de eventos: `RunStarted` identifica la sesión, `ToolCallStarted`/`ToolCallCompleted` muestran herramientas, `RunContent` actualiza texto y `RunCompleted`/`RunError` finaliza el turno.
- `GET /sessions` lista las conversaciones, `GET /sessions/{session_id}/runs` carga su historial y `DELETE /sessions/{session_id}` las elimina.
- `POST /sessions/{session_id}/rename` renombra una sesión.
- `POST /knowledge/documents` recibe un documento para indexarlo; `POST /knowledge/search` devuelve hasta tres fragmentos relevantes.
- El lector de eventos acepta el formato JSON anterior y el formato `event/data`; maneja errores HTTP y limita cada flujo a dos minutos para que no quede cargando indefinidamente.

El backend guarda las sesiones en SQLite y los documentos en una base LanceDB local persistente. Las cargas desde la interfaz aceptan PDF, TXT y MD de hasta 10 MB y 100 000 caracteres extraídos. Los PDF se convierten a texto con pypdf; los documentos con texto se dividen en fragmentos de 1000 caracteres con un solapamiento de 150 caracteres. El embedder de Gemini genera embeddings y la búsqueda vectorial usa similitud coseno. Para probar qué pasajes recupera LanceDB, usa el campo **Probar recuperación** de la barra lateral; el agente comparte la misma base de conocimiento.

Para hacer la prueba de extremo a extremo, sube `backend/examples/manual-prueba-cripta.txt` desde el panel **Base de conocimiento** y busca el código `LUNA-4827`.

La interfaz puede iniciar sesión con Google mediante NextAuth y también admite el modo invitado. El backend está pensado para la ejecución local de esta práctica; no implementa aislamiento de documentos por cuenta ni debe exponerse públicamente sin autenticación y autorización en AgentOS.

El selector **Agent** ofrece cuatro perfiles: **Asistente**, **Investigador web**, **Lector de archivos** y **Redactor**. Puedes adjuntar hasta cuatro archivos por mensaje (15 MB cada uno y 40 MB en total), incluidos imágenes, PDF, documentos de Office y formatos de texto habituales. También puedes pegar una imagen del portapapeles con `Ctrl+V` mientras el campo de mensaje está enfocado. Los archivos se envían a Gemini junto con el mensaje para que el agente seleccionado pueda analizarlos; si el modelo no admite un formato, te lo indicará.

## Conectar WhatsApp

El backend incluye un webhook para la API oficial de WhatsApp Business Platform (Meta) en `/whatsapp/webhook`.

1. En [Meta for Developers](https://developers.facebook.com/apps/), crea una app de negocio y agrega el producto **WhatsApp**. Para empezar, usa el número de prueba y los destinatarios de prueba que ofrece Meta.
2. Expón el backend por HTTPS. Meta no puede acceder a `localhost`: para probar desde tu PC, inicia un túnel HTTPS que reenvíe al puerto `7777` (por ejemplo, Cloudflare Tunnel o ngrok). En producción usa un servidor y dominio HTTPS estables. El túnel temporal debe permanecer abierto mientras pruebas.
3. En **WhatsApp → Configuration → Webhook**, configura la URL `https://<dominio-publico>/whatsapp/webhook`, inventa un `WHATSAPP_VERIFY_TOKEN` y escribe exactamente el mismo valor en el panel de Meta. Suscribe el campo `messages`. Meta documenta el [formato y verificación de webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint).
4. Copia a `backend/.env` las variables `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ALLOWED_PHONE_NUMBERS` y una versión de Graph API vigente (el proyecto usa `v26.0` de forma predeterminada). Toma los tokens y el ID del número de la configuración de WhatsApp en Meta; el secreto de app está en la configuración básica de la app. No reemplaces las variables que ya existen: agrega estas líneas y conserva los secretos privados.
5. En `WHATSAPP_ALLOWED_PHONE_NUMBERS`, agrega los números autorizados en formato internacional, solo dígitos y separados por comas (por ejemplo, código de país seguido del número). Si no hay números autorizados configurados, los mensajes se ignoran.
6. Reinicia `.\iniciar.bat` y envía un mensaje de texto al número de prueba de WhatsApp.

El webhook valida la firma HMAC de Meta, permite solo los teléfonos autorizados, evita procesar dos veces el mismo ID de mensaje y conserva una sesión de agente separada y estable por número. Los mensajes entrantes deben ser de texto y el agente responderá por WhatsApp dentro de la ventana de conversación que permite Meta. Conserva los tokens solo en `backend/.env`; nunca los envíes por chat ni los publiques.

## Conectar Telegram

Telegram funciona con *polling*: no requiere sitio web público, dominio ni túnel HTTPS. El bot corre junto al backend cuando ejecutas `.\iniciar.bat`.

1. En Telegram, abre el chat verificado **@BotFather**, envía `/newbot` y sigue los pasos para crear un bot. Copia el token que te entrega BotFather y mantenlo privado.
2. Agrega el token a `backend/.env` como `TELEGRAM_BOT_TOKEN=...`. Manténlo privado.
3. Inicia `.\iniciar.bat`, busca el bot por su nombre en Telegram y envíale `/start`. El bot te mostrará tu ID numérico. No compartas ese ID públicamente.
4. Detén el proceso del backend y coloca tu ID en `TELEGRAM_ALLOWED_CHAT_IDS` en `backend/.env`. Puedes autorizar más chats privados agregando sus IDs separados por comas. Reinicia `.\iniciar.bat`; el lanzador instala la dependencia si hace falta.

El bot responde usando el mismo agente y conserva una sesión por chat privado. Solo procesa chats incluidos en `TELEGRAM_ALLOWED_CHAT_IDS`; otros usuarios no pueden ejecutar instrucciones. Mantén el token privado. Telegram solo le permite conversar con el agente: no abre pestañas ni lee el correo. Para esas funciones habría que integrar herramientas aparte, con permisos explícitos y confirmación antes de enviar o modificar información.

Por ahora el agente puede responder, consultar su base de conocimiento y buscar en internet: no controla la computadora ni ejecuta acciones en otros servicios. Para añadir Calendar, correo u otras acciones, hay que integrar cada servicio explícitamente; las acciones que modifiquen o envíen datos deben pedir confirmación.

## Modelo y velocidad

El backend usa el modelo definido por `GEMINI_MODEL` (por defecto `gemini-3.8-flash`) y el nivel `GEMINI_THINKING_LEVEL=low` para reducir el tiempo de razonamiento. Ante errores temporales del proveedor, Agno prueba como respaldo Gemini 3.6 Flash y Gemini 3.5 Flash-Lite, en ese orden. El agente incluye los últimos 10 turnos de la sesión en el contexto para resolver seguimientos y referencias a mensajes anteriores. La búsqueda de conocimiento usa el índice local de texto; las búsquedas web se reservan para preguntas que necesitan información reciente o fuentes. Si todos los modelos disponibles devuelven `503 UNAVAILABLE`, la respuesta puede fallar por saturación del servicio; el mensaje y la sesión permanecen en el chat para que puedas volver a intentarlo.

Configura `GOOGLE_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL` y `AGENT_SEARCH_KNOWLEDGE=true` en `backend/.env`, tomando como referencia `backend/.env.example`. La búsqueda de conocimiento está habilitada por defecto; `AGENT_SEARCH_KNOWLEDGE=false` la desactiva.

## Validación

```powershell
npm run typecheck
npm test
npm run build
```

El proyecto usa Next.js, TypeScript, Tailwind CSS, Framer Motion y NextAuth. La pantalla reduce animaciones cuando el sistema tiene activado “reducir movimiento”.

<img src="https://agno-public.s3.us-east-1.amazonaws.com/assets/agent_ui_banner.svg" alt="agent-ui" style="border-radius: 10px; width: 100%; max-width: 800px;" />

## Features

- 🔗 **AgentOS Integration**: Seamlessly connect to local and live AgentOS instances
- 💬 **Modern Chat Interface**: Clean design with real-time streaming support
- 🧩 **Tool Calls Support**: Visualizes agent tool calls and their results
- 🧠 **Reasoning Steps**: Displays agent reasoning process (when available)
- 📚 **References Support**: Show sources used by the agent
- 🖼️ **Multi-modality Support**: Handles various content types including images, video, and audio
- 🎨 **Customizable UI**: Built with Tailwind CSS for easy styling
- 🧰 **Built with Modern Stack**: Next.js, TypeScript, shadcn/ui, Framer Motion, and more

## Version Support

- **Main Branch**: Supports Agno v2.x (recommended)
- **v1 Branch**: Supports Agno v1.x for legacy compatibility

## Getting Started

### Prerequisites

Before setting up Agent UI, you need a running AgentOS instance. If you haven't created one yet, check out our [Creating Your First OS](/agent-os/creating-your-first-os) guide.

> **Note**: Agent UI connects to AgentOS instances through the Agno platform. Make sure your AgentOS is running before attempting to connect.

### Installation

### Automatic Installation (Recommended)

```bash
npx create-agent-ui@latest
```

### Manual Installation

1. Clone the repository:

```bash
git clone https://github.com/agno-agi/agent-ui.git
cd agent-ui
```

2. Install dependencies:

```bash
pnpm install
```

3. Start the development server:

```bash
pnpm dev
```

4. Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Connecting to Your AgentOS

Agent UI connects directly to your AgentOS instance, allowing you to interact with your agents through a modern chat interface.

> **Prerequisites**: You need a running AgentOS instance before you can connect Agent UI to it. If you haven't created one yet, check out our [Creating Your First OS](https://docs.agno.com/agent-os/creating-your-first-os) guide.

## Step-by-Step Connection Process

### 1. Configure the Endpoint

By default, Agent UI connects to `http://localhost:7777`. You can easily change this by:

1. Hovering over the endpoint URL in the left sidebar
2. Clicking the edit option to modify the connection settings

### 2. Choose Your Environment

- **Local Development**: Use `http://localhost:7777` (default) or your custom local port
- **Production**: Enter your production AgentOS HTTPS URL

> **Warning**: Make sure your AgentOS is actually running on the specified endpoint before attempting to connect.

### 3. Configure the AgentOS token (Optional)

If AgentOS requires its own security key, enter it in the **Auth Token** section
of the sidebar. The interface sends it as the `Authorization` header. This key
is separate from Google OAuth credentials.

Never set the AgentOS key in a `NEXT_PUBLIC_` variable; those values are bundled
into browser code. Keep AgentOS on a trusted network and enable its own
authentication when other machines can reach the backend.

1. In the left sidebar, locate the "Auth Token" section
2. Click on the token field to edit it
3. Enter your authentication token
4. The interface includes it in requests to AgentOS

> **Security Note**: Authentication tokens are stored locally in global store and are included as Bearer tokens in API requests to your AgentOS instance.

### 4. Test the Connection

Once you've configured the endpoint:

1. The Agent UI will automatically attempt to connect to your AgentOS
2. If successful, you'll see your agents available in the chat interface
3. If there are connection issues, check that your AgentOS is running and accessible. Check out the troubleshooting guide [here](https://docs.agno.com/faq/agentos-connection)

## Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for contribution guidelines.

## License

This project is licensed under the [MIT License](./LICENSE).
