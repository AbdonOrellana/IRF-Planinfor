# Reinicia el servicio nginx y comprueba que de verdad se haya reiniciado (ver certificado_reiniciar_nginx.bat).
$ErrorActionPreference = 'Stop'
$Servicio = 'nginx'
$Sc = "$env:SystemRoot\System32\sc.exe"

function Esperar-Estado($estado) {
    try { (Get-Service $Servicio).WaitForStatus($estado, [TimeSpan]::FromSeconds(30)) }
    catch { throw "El servicio $Servicio no llego al estado $estado." }
}

try {
    if ((Get-Service $Servicio).Status -ne 'Stopped') {
        $salida = & $Sc stop $Servicio
        if ($LASTEXITCODE -ne 0) { throw "No se pudo detener ${Servicio}: $("$salida".Trim())" }
        Esperar-Estado 'Stopped'
    }
    for ($i = 0; $i -lt 20 -and (Get-Process nginx -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
    $salida = & $Sc start $Servicio
    if ($LASTEXITCODE -ne 0) { throw "No se pudo iniciar ${Servicio}: $("$salida".Trim())" }
    Esperar-Estado 'Running'
    Start-Sleep 2
    if (-not (Get-Process nginx -ErrorAction SilentlyContinue)) { throw 'nginx no quedo funcionando.' }
    Write-Host 'nginx reiniciado.'
} catch {
    Write-Host "ERROR al reiniciar nginx: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
