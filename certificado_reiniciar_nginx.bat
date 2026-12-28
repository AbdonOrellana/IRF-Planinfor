@echo off
:: Lo ejecuta win-acme despues de cada renovacion para que nginx use el certificado nuevo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0certificado_reiniciar_nginx.ps1"
exit /b %errorlevel%
