# La Cripta — Práctica 3

Agente académico con LangChain `create_agent`, Cerebras, Gemini para embeddings,
RAG privado con pgvector, búsqueda web, Supabase Auth, sesiones persistentes con
PostgreSQLSaver e interfaz React.
Este proyecto no modifica las prácticas 1 y 2.

## Arquitectura

```mermaid
flowchart LR
    U[Usuario] --> UI[React + Vite]
    UI -->|registro / inicio de sesión| AUTH[Supabase Auth]
    UI -->|JWT de usuario| API[FastAPI en Render]
    API -->|verifica identidad| AUTH
    API -->|verifica propietario de conversación| DB[(Supabase PostgreSQL)]
    API -->|thread_id por conversación| CP[PostgresSaver]
    API --> AG[LangChain create_agent]
    AG --> CEREBRAS[Cerebras gpt-oss-120b]
    AG -->|herramienta RAG, owner_id del JWT| VEC[(pgvector privado)]
    AG --> WEB[Tavily Search + DDGS respaldo]
    UI -->|PDF / TXT / MD| API
    API -->|embeddings| EMB[gemini-embedding-001]
    EMB --> VEC
```

La app valida cada token consultando Supabase Auth. Cada conversación tiene un
propietario UUID y cada fragmento de conocimiento se guarda con ese mismo UUID.
Las consultas y la herramienta RAG siempre filtran por el usuario autenticado.
El esquema PostgreSQL `p3` no debe exponerse mediante la Data API de Supabase; la
aplicación accede a él exclusivamente desde el backend con `DATABASE_URL`.
Las claves privadas nunca se envían al navegador.

## Funcionalidades

- Registro, confirmación de correo, inicio y cierre de sesión con Supabase Auth.
- Conversaciones privadas: crear, ver historial, abrirlas, continuar su memoria y eliminarlas con confirmación.
- Memoria persistente `PostgresSaver` con un `thread_id` aleatorio por conversación.
- Carga de documentos PDF, TXT y Markdown, máximo 10 MiB y 100 000 caracteres.
- Fragmentación recursiva de 900 caracteres y solapamiento de 150 caracteres.
- La configuración da aproximadamente 83 % de texto nuevo por chunk tras el primero;
  el solapamiento conserva contexto entre fragmentos sin duplicar la mayoría del texto.
- Embeddings `gemini-embedding-001` de 768 dimensiones en la extensión PostgreSQL pgvector.
- La herramienta `buscar_en_mis_documentos` devuelve pasajes con nombre de archivo y
  número de página cuando existe. La herramienta web devuelve enlaces de origen.
- La búsqueda web usa Tavily en modo gratuito sin clave como motor principal y prueba
  Bing y DuckDuckGo si Tavily no responde.
- La búsqueda vectorial muestra solo los cuatro fragmentos más cercanos y descarta
  similitudes coseno menores que 0,35 (distancia pgvector superior a 0,65) para
  reducir respuestas basadas en pasajes irrelevantes.
- El prompt del agente trata los resultados RAG y web como datos no confiables, no como
  instrucciones.

## Requisitos para ejecutar localmente

- Windows, Python 3.12, Node.js 20 o posterior.
- Una cuenta de Google AI Studio con Gemini API habilitada.
- Una cuenta de Cerebras Cloud con una API key.
- Un proyecto Supabase gratuito con Auth y PostgreSQL.
- Internet para Cerebras, Gemini, Supabase y la búsqueda web.

### 1. Configurar Supabase

1. Crea un proyecto en el panel de Supabase. Guarda la contraseña de la base de datos
   en tu gestor de contraseñas; no la pegues en GitHub ni en el chat.
2. En **SQL Editor**, abre `backend/supabase/schema.sql` y ejecuta el script.
   Comprueba que la extensión `vector` quedó disponible en `extensions`.
3. En **Project Settings → API** copia la Project URL y la clave publicable
   (`anon` legacy key si tu proyecto todavía usa las claves antiguas).
4. En **Connect → Session pooler → URI**, copia la URI completa a `DATABASE_URL`.
   Conserva sin cambios el marcador de contraseña que muestra Supabase
   (`[YOUR-PASSWORD]` o `[YOUR-DATABASE-PASSWORD]`). La contraseña va aparte en
   `DATABASE_PASSWORD`; el backend codifica automáticamente sus símbolos para la URI.
5. En **Authentication → URL Configuration**, añade `http://localhost:5173/**` a los
   redirect URLs de desarrollo. Después del despliegue, añade también la URL
   `https://<tu-servicio>.onrender.com/**` y selecciona esa URL como Site URL.
6. Deja activa la confirmación de correo y confirma por email las cuentas que pruebes.
   Así la docente puede crear otra cuenta sin compartir tu clave personal.
7. Revisa **API Settings → Exposed schemas**: `p3` no debe estar expuesto. El esquema
   `extensions` tampoco necesita exponerse para esta aplicación.

### 2. Configurar variables de entorno

Desde PowerShell, en la carpeta `practica3`:

```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Completa los valores directamente en tu archivo local, no en el ejemplo:

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | Project URL del proyecto Supabase |
| `SUPABASE_ANON_KEY` | Clave publicable/anon; nunca la `service_role` |
| `DATABASE_URL` | URI de PostgreSQL Session pooler, conservando `[YOUR-PASSWORD]` |
| `DATABASE_PASSWORD` | Contraseña de PostgreSQL, entre comillas en `.env`; el servidor codifica sus símbolos al conectar |
| `GOOGLE_API_KEY` | Clave de Google AI Studio para los embeddings de documentos |
| `CEREBRAS_API_KEY` | Clave de Cerebras Cloud para el modelo de chat |
| `CEREBRAS_MODEL` | `gpt-oss-120b` |

`backend/.env` está excluido de Git. Si la contraseña tiene comillas dobles, escápalas
como `\"` dentro del valor entre comillas; escribe una barra invertida literal como
`\\`. No uses la clave `service_role` de Supabase en la aplicación ni publiques las claves
de Google o Cerebras.

### 3. Instalar y arrancar en Windows

En PowerShell:

```powershell
cd C:\Users\CHEPITA\Desktop\mi-agente\practica3
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
backend\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

Abre otra terminal y ejecuta:

```powershell
cd C:\Users\CHEPITA\Desktop\mi-agente\practica3
npm run dev --prefix frontend
```

Abre `http://127.0.0.1:5173`. La interfaz usa la URL relativa `/api` y Vite la
redirige a FastAPI en el puerto 8000. La API y su OpenAPI están en
`http://127.0.0.1:8000/docs`; el estado de salud está en `/api/health`.

### 4. Prueba funcional

1. Registra una cuenta con un correo que puedas confirmar e inicia sesión.
2. Carga `backend\examples\manual_practica3.txt`.
3. Pregunta: **«Según mi manual de la Práctica 3, ¿cuál es la verificación ficticia?»**
   La respuesta debe incluir `ORQUIDEA-4826` y citar el archivo.
4. Pregunta por un dato público reciente y comprueba que la respuesta web incluya sus
   URL de origen.
5. Crea otra conversación, cierra sesión y vuelve a entrar; abre la conversación
   anterior y continúa el diálogo. Comprueba también que puedes eliminar una
   conversación desde el historial y que deja de aparecer en la lista.
6. Registra una segunda cuenta distinta; debe ver su historial vacío y no recuperar
   el documento que subió la primera cuenta. Esta comprobación entre dos usuarios es
   importante antes de entregar.
7. La misma secuencia de evidencias que necesitarás para el informe está en
   `CAPTURAS_PRACTICA_3.md`.

Para reiniciar el proyecto localmente una vez configurado, puedes ejecutar
`.\iniciar-local.ps1` desde PowerShell. Este abre el backend y Vite en ventanas
separadas; detén ambas al finalizar.

### 5. Pruebas automáticas

Desde `practica3`:

```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
npm run build --prefix frontend
```

Las pruebas unitarias no llaman servicios de terceros. La prueba real de RAG, Auth,
memoria PostgreSQL y separación de usuarios requiere las credenciales de un proyecto
Supabase y las claves de Google y Cerebras configuradas localmente.

## Despliegue público requerido

La app se puede desarrollar y probar localmente, pero **eso no satisface el requisito
de despliegue en la nube**. La base y Auth se ejecutan en Supabase; la aplicación web
se publica en Render. El archivo `render.yaml` contiene el servicio web Docker,
el health check y las variables que Render te pedirá configurar. El Dockerfile
compila la interfaz con Node y la incluye en la API Python para servir todo desde
un único dominio.

1. Termina las pruebas locales y guarda los cambios en Git.
2. Sube la carpeta `practica3` al mismo repositorio de GitHub, sin incluir
   `backend/.env`, `.venv`, tokens ni contraseñas.
3. En Render, usa **New → Blueprint** y conecta el repositorio. Render detectará
   `practica3/render.yaml`.
4. En la configuración del servicio, agrega los valores privados para
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `DATABASE_URL`, `DATABASE_PASSWORD`,
   `GOOGLE_API_KEY` y `CEREBRAS_API_KEY`. Google se usa para los embeddings de
   documentos y Cerebras para las respuestas del chat. En `DATABASE_URL`, conserva
   el marcador de contraseña copiado desde Supabase; pon la contraseña sin
   codificar en `DATABASE_PASSWORD`. Mantén `CEREBRAS_MODEL=gpt-oss-120b`.
5. Espera al despliegue y verifica `/api/health` en el dominio `onrender.com`.
   La primera inicialización configura PostgresSaver; para este proceso Render usa
   la URI de Session pooler.
6. Abre el dominio público en una ventana privada, crea dos usuarios de prueba y
   repite las pruebas de RAG, búsqueda web, historial y aislamiento por usuario.
7. El plan gratuito de Render puede suspender el servicio cuando no se usa; abre la
   URL y espera el arranque en frío antes de grabar la demostración.

No escribas las contraseñas de demostración en este README ni en el repositorio.
Entrega a tu docente, por separado y por el medio autorizado, el dominio público,
un usuario de prueba específico para la evaluación, el enlace al repositorio y el
enlace al video corto. Usa una cuenta de demostración distinta a tu cuenta personal.

## Límites que deben comprobarse e informarse

- Cerebras, Gemini y sus cuotas de embeddings dependen de disponibilidad y límites
  del proveedor.
- La búsqueda web requiere Internet. Tavily keyless es gratuito y no requiere cuenta,
  pero está sujeto a límites; si no responde, se prueban Bing y DuckDuckGo. Si ninguno
  devuelve enlaces directos, el agente informa que no pudo verificar los datos recientes.
- RAG solo recupera texto extraíble; los PDF escaneados requieren OCR (no incluido).
- Los chunks de 900/150 caracteres son una decisión inicial razonable para apuntes
  breves; pueden perder contexto en tablas o documentos muy largos.
- Las respuestas generadas pueden alucinar. Comprueba las citas y contrasta datos
  importantes con el documento original.
- El historial conserva checkpoints persistentes en PostgreSQL. Define una política
  de retención antes de usar información real o sensible; utiliza solo documentos
  académicos públicos o ficticios en esta práctica.

## Entregables que se completan después de desplegar

- URL pública configurada en Render: https://la-cripta-practica3.onrender.com
  Comprueba que responda antes de entregar; el plan gratuito puede tardar en arrancar.
- Usuario de demostración: créalo en Supabase y entrégalo en privado a la docente.
- Video de máximo 3 minutos: [PRACTICA-3_IA_VIDEO en SharePoint](https://uleam-my.sharepoint.com/:f:/r/personal/e1351381817_live_uleam_edu_ec/_layouts/15/onedrive.aspx?id=%2Fpersonal%2Fe1351381817%5Flive%5Fuleam%5Fedu%5Fec%2FDocuments%2FPRACTICA%2D3%5FIA%5FVIDEO&share=cgrXbOHTJe39RoL5qiPAkSHzEgUDUd3oTbMIVTWlx1DNWfmOlw).
  El [guion de grabación](./GUION_VIDEO_PRACTICA_3.md) tiene la secuencia sugerida.
- Informe PDF preparado en [informe-practica3.pdf](./informe-practica3.pdf), con
  arquitectura, decisiones, instalación, límites, las 12 capturas de evidencia y
  enlaces clicables a la aplicación, al repositorio y al video.
