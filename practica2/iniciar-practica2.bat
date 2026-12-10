@echo off
setlocal
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv\Scripts\python.exe" (
  echo No existe el entorno virtual del backend. Sigue primero practica2\README.md.
  pause
  exit /b 1
)
if not exist "%ROOT%frontend\node_modules" (
  echo No se encuentran las dependencias del frontend. Entra a frontend y ejecuta npm install.
  pause
  exit /b 1
)
if not exist "%ROOT%backend\.env" (
  copy "%ROOT%backend\.env.example" "%ROOT%backend\.env" >nul
)
findstr /r /c:"^GOOGLE_API_KEY=." "%ROOT%backend\.env" >nul
if errorlevel 1 (
  echo Antes de iniciar, configura GOOGLE_API_KEY en backend\.env.
  echo Se abrira el archivo localmente. No compartas ni fotografies la clave.
  start "" notepad "%ROOT%backend\.env"
  echo Guarda el archivo en Notepad y vuelve aqui.
  pause
  findstr /r /c:"^GOOGLE_API_KEY=." "%ROOT%backend\.env" >nul
  if errorlevel 1 (
    echo No se encontro GOOGLE_API_KEY. Completa la configuracion y ejecuta el inicio otra vez.
    pause
    exit /b 1
  )
)

start "Practica 2 - AgentOS API" /D "%ROOT%backend" "%ROOT%backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 7782
start "Practica 2 - Interfaz propia" /D "%ROOT%frontend" "%ComSpec%" /k "npm run dev"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:3002/"
echo.
echo AgentOS: http://127.0.0.1:7782/docs
echo Interfaz propia abierta en el navegador: http://127.0.0.1:3002
echo Para apagar, cierra las dos ventanas de servicios.
endlocal
