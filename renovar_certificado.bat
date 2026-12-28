@echo off
:: Renueva el certificado HTTPS de services.planinfor.cl validando por el puerto 80 (no necesita acceso al DNS).
:: Deja configurada la renovacion automatica. Ejecutar como Administrador.
net session >nul 2>&1
if not %errorLevel% == 0 (
    echo ERROR: DEBES EJECUTAR ESTE ARCHIVO COMO ADMINISTRADOR
    pause
    exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0renovar_certificado.ps1"
pause
