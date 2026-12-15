$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $root "backend\.venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath (Join-Path $root "backend\.env"))) {
    throw "Primero copia backend\.env.example a backend\.env y completa tus claves localmente."
}
if (-not (Test-Path -LiteralPath $python)) {
    throw "Primero crea backend\.venv e instala backend\requirements.txt."
}
if (-not (Test-Path -LiteralPath (Join-Path $root "frontend\node_modules"))) {
    throw "Primero ejecuta npm ci --prefix frontend."
}

$backend = "Set-Location '$root'; & '$python' -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000"
$frontend = "Set-Location '$root'; npm run dev --prefix frontend"
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", $backend
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", $frontend
Write-Output "Abre http://127.0.0.1:5173. Cierra las dos terminales para detener la aplicación."
