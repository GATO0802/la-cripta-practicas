@echo off
setlocal

set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%agent-ui"
set "PYTHON=%BACKEND%\.venv\Scripts\python.exe"

where node >nul 2>&1
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo para iniciar la interfaz.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo No se encontro npm. Instala Node.js con npm para iniciar la interfaz.
  pause
  exit /b 1
)

if not exist "%PYTHON%" (
  echo No se encontro el entorno Python del backend:
  echo   %PYTHON%
  echo Instala los requisitos del backend antes de iniciar la aplicacion.
  pause
  exit /b 1
)

"%PYTHON%" -c "import telegram" >nul 2>&1
if errorlevel 1 (
  echo Instalando las dependencias del bot de Telegram...
  "%PYTHON%" -m pip install -r "%BACKEND%\requirements.txt"
  if errorlevel 1 (
    echo No se pudieron instalar las dependencias de Telegram.
    pause
    exit /b 1
  )
)

if not exist "%FRONTEND%\node_modules\next\dist\bin\next" (
  echo Instalando las dependencias de la interfaz...
  pushd "%FRONTEND%"
  call npm install
  if errorlevel 1 (
    popd
    echo No se pudieron instalar las dependencias de la interfaz.
    pause
    exit /b 1
  )
  popd
)

if not exist "%FRONTEND%\.env.local" (
  echo Falta la configuracion local de Google OAuth:
  echo   %FRONTEND%\.env.local
  echo Copia .env.local.example a .env.local y completa GOOGLE_CLIENT_ID,
  echo GOOGLE_CLIENT_SECRET y NEXTAUTH_SECRET antes de iniciar.
  pause
  exit /b 1
)

set "GOOGLE_OAUTH_MISSING="
findstr /r /c:"^GOOGLE_CLIENT_ID=." "%FRONTEND%\.env.local" >nul
if errorlevel 1 (
  set "GOOGLE_OAUTH_MISSING=1"
)
findstr /r /c:"^GOOGLE_CLIENT_SECRET=." "%FRONTEND%\.env.local" >nul
if errorlevel 1 (
  set "GOOGLE_OAUTH_MISSING=1"
)
findstr /r /c:"^NEXTAUTH_SECRET=." "%FRONTEND%\.env.local" >nul
if errorlevel 1 (
  set "GOOGLE_OAUTH_MISSING=1"
)
if defined GOOGLE_OAUTH_MISSING (
  echo AVISO: revisa que GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y NEXTAUTH_SECRET
  echo tengan valor en agent-ui\.env.local para habilitar el inicio de sesion.
)

netstat -ano -p tcp | findstr /r /c:":7777 .*LISTENING" >nul
if errorlevel 1 (
  start "AgentOS - Backend" /D "%BACKEND%" "%PYTHON%" main.py
) else (
  echo AgentOS ya esta activo en el puerto 7777; no se iniciara otra copia.
)

netstat -ano -p tcp | findstr /r /c:":3000 .*LISTENING" >nul
if errorlevel 1 (
  if exist "%FRONTEND%\.next\BUILD_ID" (
    echo Usando la compilacion existente de la interfaz.
    start "La Cripta - Interfaz" /D "%FRONTEND%" "%ComSpec%" /k "npm run start"
  ) else (
    echo Compilando la interfaz por primera vez. Cierra programas para liberar memoria.
    start "La Cripta - Interfaz" /D "%FRONTEND%" "%ComSpec%" /k "npm run build && npm run start"
  )
) else (
  echo La interfaz ya esta activa en el puerto 3000; no se iniciara otra copia.
)

echo.
echo Backend:   http://localhost:7777
echo Interfaz:  http://localhost:3000
echo Cierra las ventanas de los servicios para detenerlos.

for /l %%i in (1,1,120) do (
  curl.exe --silent --fail --max-time 2 http://127.0.0.1:3000/login -o nul >nul 2>&1
  if not errorlevel 1 goto open_browser
  ping 127.0.0.1 -n 2 >nul
)

echo La interfaz aun esta iniciando. Abre http://localhost:3000 en unos segundos.
goto finish

:open_browser
start "" "http://localhost:3000"

:finish
endlocal
