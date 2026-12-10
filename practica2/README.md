# La Cripta — Práctica de Agno #2

Proyecto **independiente** de la Práctica 1. Esta entrega construye una interfaz React propia y la conecta con la API REST de AgentOS.

## Arquitectura

- `frontend/`: React, TypeScript y Vite; es una interfaz propia, no Agent UI.
- `backend/`: FastAPI + AgentOS, cuentas y sesiones SQLite, API de documentos y runs del agente.
- Qdrant local persistente: los vectores están en `backend/data/qdrant/`; no hace falta Docker.
- Gemini genera las respuestas y embeddings. DuckDuckGoTools y Newspaper4kTools son herramientas del agente.
- Las cuentas se registran en la propia aplicación. Las contraseñas se guardan con scrypt; el token de sesión es JWT.
- Las conversaciones y los documentos son privados para la cuenta que los creó.

## Requisitos

- Python 3.12 o posterior.
- Node.js 20 o posterior y npm.
- Una clave Google AI Studio con cuota disponible para Gemini.
- Conexión a Internet para Gemini y búsqueda web.

## Instalar en Windows

Abre PowerShell en esta carpeta:

```powershell
cd C:\Users\CHEPITA\Desktop\mi-agente\practica2
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd frontend
npm ci
cd ..
notepad backend\.env
```

`backend\.env` ya se crea junto al proyecto a partir de la plantilla. Escribe localmente tu clave en `GOOGLE_API_KEY`. El archivo está excluido de Git; no compartas ni captures la clave. Para cambiar el modelo se puede editar `GEMINI_MODEL`.

## Iniciar la aplicación

Desde `practica2` ejecuta:

```powershell
.\iniciar-practica2.bat
```

Se abrirán dos terminales: API AgentOS en `http://127.0.0.1:7782` y la interfaz propia en `http://127.0.0.1:3002`. La documentación REST/OpenAPI está en `http://127.0.0.1:7782/docs`.

Qdrant local mantiene un bloqueo exclusivo sobre su carpeta persistente. Ejecuta una sola instancia del backend a la vez; antes de volver a iniciarlo, cierra la ventana de AgentOS que ya estaba abierta. El lanzador inicia Uvicorn sin recarga automática. El agente y la API comparten el cliente Qdrant síncrono para que las búsquedas de Agno no abran otro cliente local incompatible.

Abre la interfaz, crea una cuenta nueva (usuario de 3–32 caracteres y contraseña de al menos 10 caracteres) o inicia sesión. Las bases se crean en `backend\data\`.

## Verificaciones del deber

1. `/docs`: mostrar los endpoints de AgentOS y los endpoints propios de cuentas y Qdrant.
2. Usuario: registrar una cuenta, cerrar sesión e iniciar sesión.
3. Sesiones: crear dos conversaciones, abrir una, renombrarla, enviar mensajes, ver el historial y eliminarla.
4. Herramienta: cambiar a una consulta que requiera fuentes actuales; `WEB_SEARCH` debe aparecer en el run de AgentOS y la respuesta debe citar el resultado.
5. Vector DB: cargar `backend\examples\manual-prueba-practica2.txt`. La interfaz informa los fragmentos indexados. Buscar `código ficticio de verificación` debe recuperar `NUBE-7351`.
6. Agente + documentos: preguntar «Según el manual de la Práctica 2, ¿cuál es el código ficticio de verificación?»; respuesta esperada: `NUBE-7351`.
7. Qdrant persistente: estadísticas autenticadas en `GET /api/v1/knowledge/stats`; colección local `practica2_knowledge` en `backend\data\qdrant`.

La estrategia es de tamaño fijo: 1000 caracteres por fragmento y 150 de solapamiento. Los embeddings se generan con `gemini-embedding-001`, dimensión 1536, configurada en GeminiEmbedder.

## Pruebas

```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
cd frontend
npm run build
```

El run del agente usa el endpoint REST de AgentOS `POST /agents/{agent_id}/runs`. Las rutas de sesión del frontend consultan FastAPI, que limita cada sesión al usuario propietario y pasa su identificador a AgentOS. Archivos aceptados: PDF, TXT y MD; máximo 5 MB; hasta 100 000 caracteres extraídos.

## Capturas e informe

Sigue `CAPTURAS_PRACTICA_2.md`. Guarda exclusivamente las imágenes de esta práctica en `capturas/`. El informe a completar es `INFORME_PRACTICA_2.md`; después de insertar todas las evidencias se generará su PDF.

Repositorio: <https://github.com/GATO0802/la-cripta-practicas>
