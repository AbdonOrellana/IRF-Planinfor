# Ver renovar_certificado.bat. Con -SoloComprobar prueba la configuracion de nginx y no cambia nada.
param(
    [string]$Nginx = 'C:\nginx-1.30.0',
    [switch]$SoloComprobar
)
$ErrorActionPreference = 'Stop'
$Dominio = 'services.planinfor.cl'
$Wacs = 'C:\Sistema Liquidacion\win-acme\wacs.exe'
$IdRenovacion = 'D4RXd3HXGka1UyOACPCTEw'   # la renovacion manual que ya existe: se reemplaza, no se duplica
$Conf = "$Nginx\conf\nginx.conf"
$Nuevo = "$Nginx\conf\nginx.conf.nuevo"
$Webroot = "$Nginx\acme"

function Probar-Ruta {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 "http://$Dominio/.well-known/acme-challenge/prueba.txt"
        return ([Text.Encoding]::ASCII.GetString($r.RawContentStream.ToArray()).Trim() -eq 'ok')
    } catch { return $false }
}

try {
    Write-Host '[1/4] Preparando nginx...'
    $texto = [IO.File]::ReadAllText($Conf)
    $cambiar = $texto -notmatch 'acme-challenge'
    if ($cambiar) {
        # Solo se agrega una ruta al servidor del puerto 80; el resto de la configuracion queda igual
        $patron = [regex]'(?m)^(\s*listen\s+80;\s*?\r?\n\s*server_name\s+services\.planinfor\.cl;[ \t]*\r?\n)'
        if ($patron.Matches($texto).Count -ne 1) { throw 'No se encontro el servidor del puerto 80 en nginx.conf.' }
        $ruta = $Webroot.Replace('\', '/')
        $bloque = "`n        location ^~ /.well-known/acme-challenge/ {`n            root `"$ruta`";`n            default_type text/plain;`n        }`n"
        $texto = $patron.Replace($texto, { param($m) $m.Value + $bloque })
        [IO.File]::WriteAllText($Nuevo, $texto, [Text.Encoding]::ASCII)
        & "$Nginx\nginx.exe" -t -p "$Nginx" -c 'conf/nginx.conf.nuevo'
        if ($LASTEXITCODE -ne 0) { throw 'La configuracion nueva de nginx no es valida. No se cambio nada.' }
    }
    if ($SoloComprobar) { Write-Host 'Comprobacion correcta. No se cambio nada.'; return }

    New-Item -ItemType Directory -Force "$Webroot\.well-known\acme-challenge" | Out-Null
    if ($cambiar) {
        Copy-Item $Conf "$Conf.respaldo_$(Get-Date -Format yyyyMMdd_HHmmss)"
        Copy-Item $Nuevo $Conf -Force
    }

    Write-Host '[2/4] Comprobando el puerto 80...'
    $prueba = "$Webroot\.well-known\acme-challenge\prueba.txt"
    [IO.File]::WriteAllText($prueba, 'ok')
    try {
        # Si nginx aun usa la configuracion anterior, se reinicia y se vuelve a probar
        if (-not (Probar-Ruta)) {
            & "$PSScriptRoot\certificado_reiniciar_nginx.bat"
            if ($LASTEXITCODE -ne 0) { throw 'nginx no se pudo reiniciar. No se pidio el certificado.' }
            if (-not (Probar-Ruta)) { throw 'El puerto 80 no entrega el archivo de prueba. No se pidio el certificado.' }
        }
    } finally { Remove-Item $prueba }

    Write-Host '[3/4] Pidiendo el certificado...'
    & $Wacs --source manual --host $Dominio --id $IdRenovacion --validation filesystem --webroot $Webroot `
        --store pemfiles --pemfilespath "$Nginx\certs" `
        --installation script --script "$PSScriptRoot\certificado_reiniciar_nginx.bat" --accepttos
    if ($LASTEXITCODE -ne 0) { throw "win-acme no pudo renovar el certificado (codigo $LASTEXITCODE)." }

    Write-Host '[4/4] Comprobando la web...'
    Start-Sleep 5
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    $salud = Invoke-RestMethod -TimeoutSec 20 "https://${Dominio}:8091/api/health"
    if ($salud.status -ne 'ok') { throw 'La web no respondio correctamente.' }
    Write-Host "`nCERTIFICADO RENOVADO. La web ya responde en https://${Dominio}:8091" -ForegroundColor Green
} catch {
    Write-Host "`nERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if (Test-Path $Nuevo) { Remove-Item $Nuevo }
}
