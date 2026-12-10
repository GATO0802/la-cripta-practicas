# Práctica de Agno #2

## Portada

**Facultad:** Ciencias de la Vida y Tecnologías  
**Carrera:** Ingeniería de Software  
**Nivel:** 4to Nivel  
**Paralelo:** b  
**Tema:** PRACTICA #2  
**Autor:** Macias Palma Jesús Jacinto  
**Docente:** Ing. Israel Gómez Calderón, Mg.  
**Período:** 2026-2  

> **Figura 1. Interfaz propia de la Práctica 2.**
>
> ![Interfaz propia de la Práctica 2](./capturas/01-portada-interfaz.png)

## Índice

1. Introducción y objetivos
2. Arquitectura y tecnologías
3. Instalación y configuración
4. Ejecución y documentación REST
5. Registro, inicio de sesión y conversaciones
6. Base vectorial persistente y recuperación
7. Herramienta del agente
8. Evidencias y cumplimiento
9. Conclusiones

## 1. Introducción y objetivos

En la Práctica 1 se utilizó Agent UI como base open source. Para esta práctica se desarrolló en una carpeta independiente una interfaz propia con React y TypeScript, conectada a la API REST de AgentOS. El backend usa Agno y FastAPI, registra un agente con herramientas y conserva conversaciones, cuentas y documentos.

Los objetivos son implementar registro e inicio de sesión, crear y administrar sesiones con historial, conectar el agente a través de la API REST y verificar una base vectorial persistente mediante carga, búsqueda y una pregunta basada en el documento.

## 2. Arquitectura y tecnologías

| Componente | Tecnología |
|---|---|
| Interfaz original de esta práctica | Aplicación propia React + TypeScript + Vite |
| API del asistente | Python, FastAPI y Agno AgentOS |
| Runs del agente | REST `POST /agents/{agent_id}/runs` |
| Cuentas y conversaciones | SQLite local; contraseñas scrypt y JWT |
| Base vectorial | Qdrant local persistente en `backend/data/qdrant` |
| Embeddings | Gemini `gemini-embedding-001`, 1536 dimensiones |
| Chunking | 1000 caracteres y solapamiento de 150 |
| Herramientas | DuckDuckGoTools y Newspaper4kTools |
| Archivos | PDF, TXT y MD; máximo 5 MB |

> **Figura 2. Arquitectura y comunicación entre la interfaz, AgentOS y Qdrant.**
>
> `React/TypeScript (3002) -> FastAPI + autenticación -> AgentOS /runs -> Gemini`
>
> `                                          -> Qdrant local persistente (embeddings)`
>
> `                                          -> DuckDuckGoTools / Newspaper4kTools`

Las cuentas se autentican mediante tokens bearer. Las rutas privadas verifican el usuario propietario de cada sesión; los documentos vectoriales se escriben y consultan con un `user_id` de Qdrant para separarlos entre cuentas.

## 3. Instalación y configuración

### 3.1 Requisitos

Se requiere Python 3.12 o posterior, Node.js 20 o posterior, npm y una clave válida de Gemini con cuota disponible. No se requiere Docker: Qdrant utiliza almacenamiento local persistente.

Los comandos de instalación quedan documentados arriba para que el procedimiento pueda repetirse. Las capturas individuales de versiones e instalación son complementarias; las evidencias del funcionamiento, sesiones, documentos y recuperación vectorial se muestran en las figuras siguientes.

### 3.2 Backend

Desde la carpeta `practica2`:

```powershell
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

La configuración local se crea a partir de `backend\.env.example`:

```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Añadir la clave a `GOOGLE_API_KEY` directamente en ese archivo local. No fotografiar el archivo ni subirlo al repositorio.

### 3.3 Interfaz

```powershell
Set-Location C:\Users\CHEPITA\Desktop\mi-agente\practica2\frontend
npm install
```

## 4. Ejecución y documentación REST

Desde `practica2`:

```powershell
.\iniciar-practica2.bat
```

La API y la interfaz se ejecutan en ventanas independientes. AgentOS/FastAPI está en `http://127.0.0.1:7782`; la interfaz propia está en `http://127.0.0.1:3002`. La documentación interactiva de la API está en `/docs`.

> **Figura 6. Servicios de AgentOS y Vite iniciados.**
>
> ![Terminales con AgentOS y Vite en ejecución](./capturas/05-ejecucion-servicios.png)

> **Figura 7. Endpoints REST documentados por AgentOS y la aplicación.**
>
> ![Documentación REST de AgentOS, autenticación y sesiones](./capturas/06-agentos-docs.png)

## 5. Registro, inicio de sesión y conversaciones

La aplicación permite registrar una cuenta y posteriormente iniciar sesión. Las contraseñas se almacenan derivadas mediante scrypt; el token JWT autoriza las rutas protegidas. La base SQLite persiste cuentas, sesiones y mensajes en `backend\data\practice2.sqlite3`.

> **Figura 8. Registro e inicio de sesión en la interfaz propia.**
>
> ![Formulario de registro](./capturas/07-formulario-registro.png)
>
> ![Interfaz con la cuenta JESUS y sesión iniciada](./capturas/08-inicio-sesion.png)

Desde la barra lateral se crea una conversación, se abre su historial, se cambia el nombre y se elimina. El backend comprueba la propiedad antes de mostrar o modificar una sesión. El texto enviado se reenvía al endpoint de AgentOS con los identificadores de usuario y sesión, y las respuestas se muestran en el chat.

> **Figura 9. Lista de conversaciones e historial de la sesión seleccionada.**
>
> ![Lista de conversaciones e historial de la sesión abierta](./capturas/14-respuesta-documento.png)

> **Figura 10. Sesión renombrada desde la interfaz.**
>
> ![Conversación renombrada a Prueba renombrada](./capturas/10-renombrar-sesion.png)

> **Figura 17. Sesión de prueba eliminada desde la interfaz.**
>
> ![Aviso de confirmación para eliminar la conversación de prueba](./capturas/17-eliminar-sesion-confirmacion.png)
>
> ![Lista actualizada después de eliminar Nueva conversación](./capturas/17-eliminar-sesion.png)

## 6. Base vectorial persistente y recuperación

La aplicación guarda los vectores en la colección `practica2_knowledge` de Qdrant, en el directorio `backend\data\qdrant`. El embedder de Google es `gemini-embedding-001` con 1536 dimensiones y similitud coseno. Cada documento se divide en ventanas de 1000 caracteres con un solapamiento de 150 para preservar contexto entre fragmentos.

Para la prueba se carga desde la interfaz `backend\examples\manual-prueba-practica2.txt`. El documento contiene el valor ficticio `NUBE-7351`.

> **Figura 11. Carga del documento desde la interfaz.**
>
> ![Documento indexado correctamente en Qdrant](./capturas/11-carga-documento.png)

> **Figura 12. Pasaje recuperado mediante búsqueda vectorial.**
>
> ![Resultado de búsqueda con NUBE-7351](./capturas/12-busqueda-vectorial.png)

> **Figura 13. Estado de Qdrant, fragmentos y parámetros visibles en la interfaz.**
>
> ![La interfaz indica Qdrant, persistencia, un fragmento y la configuración del chunking](./capturas/15-herramienta-web.png)

> **Figura 14. Respuesta del agente basada en el documento.**
>
> ![El agente recupera el documento y responde con el código NUBE-7351](./capturas/14-respuesta-documento.png)

El endpoint autenticado `GET /api/v1/knowledge/stats` muestra el número de fragmentos pertenecientes al usuario conectado. Qdrant conserva la colección en disco y no depende de la memoria temporal del proceso.

## 7. Herramienta del agente

El agente está configurado con DuckDuckGoTools y Newspaper4kTools. La captura de la figura 15 registra una consulta de actualidad y presenta los enlaces de las fuentes consultadas.

> **Figura 15. Consulta web del agente con las fuentes consultadas.**
>
> ![Respuesta web del agente con enlaces directos a cuatro fuentes consultadas](./capturas/15-herramienta-web.png)

La captura recibida después de reforzar las instrucciones muestra la sección de fuentes consultadas con enlaces directos. El agente está configurado con `DuckDuckGoTools`, y las instrucciones requieren ejecutar `web_search` para solicitudes de actualidad o fuentes, incluir los enlaces devueltos y declarar si la búsqueda falla.

## 8. Evidencias y cumplimiento

| Requisito | Evidencia |
|---|---|
| Agno + AgentOS y ejecución de servicios | Figura 6 |
| Exploración de endpoints REST | Figura 7, `/docs` |
| Interfaz propia | Figuras 1 y 8 |
| Registro e inicio de sesión | Figura 8 |
| Crear y abrir sesiones; mostrar historial | Figuras 9 y 16 |
| Renombrar una sesión | Figura 10, falta la captura |
| Eliminar una sesión | Figura 17, falta la captura |
| Base vectorial persistente, embeddings y chunking | Sección 6 y figura 13; estado visible en la interfaz |
| Carga desde interfaz y recuperación correcta | Figuras 11 y 12 |
| Respuesta del agente basada en el documento | Figura 14 |
| Herramienta web conectada y configurada | DuckDuckGoTools en `main.py` |
| Consulta web con fuentes visibles | Figura 15 |
| Instalación, ejecución y conclusiones | Secciones 3, 4 y 9 |

> **Figura 16. Historial visible de la conversación seleccionada.**
>
> ![Mensajes anteriores y respuesta del agente en la conversación seleccionada](./capturas/14-respuesta-documento.png)

**Repositorio:** [GATO0802/la-cripta-practicas](https://github.com/GATO0802/la-cripta-practicas). La carpeta específica del código de esta práctica es `practica2/`.

## 9. Conclusiones

En esta práctica se construyó una interfaz propia separada de Agent UI y se conectó al backend mediante la API REST de AgentOS. El backend registra el agente y sus herramientas, y una capa de autenticación permite asociar sesiones, historial y documentos al usuario que inició sesión.

La integración de Qdrant local proporciona persistencia vectorial en disco. Las capturas verifican la carga del documento, la recuperación del fragmento `NUBE-7351`, la respuesta correcta del agente y una consulta web con enlaces a las fuentes consultadas. La interfaz también muestra el estado de Qdrant, el número de fragmentos y los parámetros del chunking. Se incluyen evidencias del renombrado y de la eliminación de una conversación de prueba, manteniendo las otras sesiones. Los pasos de instalación están documentados con sus comandos. La API y la UI pueden evolucionar de manera independiente gracias a sus contratos HTTP.

## Referencias

- Agno: <https://www.agno.com/>
- AgentOS API: <https://docs.agno.com/reference-api/overview>
- Qdrant: <https://qdrant.tech/documentation/>
- Vite: <https://vite.dev/>

---

**Estado de evidencias:** se integraron las capturas de ejecución, registro, inicio de sesión, documentación REST, gestión de sesiones, carga, búsqueda vectorial, respuesta del agente e investigación web con fuentes en `capturas/`.
