# Génère l'application Android (WebView Capacitor plein écran, sans barre Chrome).
# Prérequis : Android Studio installé (fournit le JDK 21 et le SDK Android), fichier .env de production.
#   .\scripts\build-apk.ps1                                   → APK de test (debug), installable directement
#   .\scripts\build-apk.ps1 -Release                          → APK signé (diffusion hors Play Store)
#   .\scripts\build-apk.ps1 -Bundle -VersionCode 2 -VersionName 1.1   → .aab signé pour le Google Play Store
# Signature : variables MADRASSA_KEYSTORE, MADRASSA_KEYSTORE_PASSWORD, MADRASSA_KEY_ALIAS (voir docs/PLAY_STORE.md)
param([switch]$Release, [switch]$Bundle, [int]$VersionCode = 1, [string]$VersionName = '1.0')
# Les outils (npm, gradle) écrivent leurs avertissements sur stderr : on se fie à leur code retour ($LASTEXITCODE)
$ErrorActionPreference = 'Continue'
Set-Location (Join-Path $PSScriptRoot '..')

if (-not $env:JAVA_HOME) {
  $jbr = 'C:\Program Files\Android\Android Studio\jbr'
  $jdk = Get-ChildItem 'D:\Outils\jdk21' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1   # JDK 21 hors Android Studio (29/10)
  if (Test-Path $jbr) { $env:JAVA_HOME = $jbr } elseif ($jdk) { $env:JAVA_HOME = $jdk.FullName } else { throw 'JAVA_HOME introuvable : installez Android Studio.' }
}
if (-not $env:ANDROID_HOME) {
  $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
  if (Test-Path $sdk) { $env:ANDROID_HOME = $sdk } else { throw 'SDK Android introuvable : ouvrez Android Studio une première fois.' }
}
if (-not (Test-Path '.env')) { throw 'Fichier .env manquant (URL et clé publique Supabase).' }

$signe = $Release -or $Bundle
if ($signe) {
  foreach ($v in 'MADRASSA_KEYSTORE', 'MADRASSA_KEYSTORE_PASSWORD', 'MADRASSA_KEY_ALIAS') {
    if (-not (Get-Item "env:$v" -ErrorAction SilentlyContinue)) { throw "Variable d'environnement $v manquante (voir docs/PLAY_STORE.md)." }
  }
  if (-not (Test-Path $env:MADRASSA_KEYSTORE)) { throw "Keystore introuvable : $env:MADRASSA_KEYSTORE" }
}

# Garde-fou : aucun secret serveur ne doit finir dans l'application
$secrets = Select-String -Path .env -Pattern 'SERVICE_ROLE|HELLOASSO_CLIENT_SECRET|BREVO_API_KEY' -SimpleMatch:$false
if ($secrets) { throw "Le fichier .env contient un secret serveur ($($secrets.Line.Split('=')[0])) : retirez-le, il serait embarqué dans l'APK." }

if ((Select-String -Path .env -Pattern '^VITE_PUSH_ENABLED=true' -Quiet) -and -not (Test-Path 'android\app\google-services.json')) {
  throw 'VITE_PUSH_ENABLED=true mais android\app\google-services.json est absent : l''application planterait.'
}
npm run build
if ($LASTEXITCODE) { throw 'Échec du build web.' }
if (Select-String -Path dist\assets\*.js -Pattern 'service_role' -Quiet) { throw 'Le bundle contient une clé de service : publication bloquée.' }
# Le paquet de mise à jour (dist\maj) sert au site, pas à l'APK : on ne l'embarque pas
if (Test-Path dist\maj) { Remove-Item -Recurse -Force dist\maj }
# Ni l'APK téléchargeable du site (public\madrassa.apk)
Remove-Item -Force dist\*.apk -ErrorAction SilentlyContinue
npx cap sync android
if ($LASTEXITCODE) { throw 'Échec de cap sync.' }

$tache = if ($Bundle) { 'bundleRelease' } elseif ($Release) { 'assembleRelease' } else { 'assembleDebug' }
Push-Location android
try {
  .\gradlew.bat $tache "-PmadrassaVersionCode=$VersionCode" "-PmadrassaVersionName=$VersionName"
  if ($LASTEXITCODE) { throw 'Échec Gradle.' }
  $sortie = if ($Bundle) { 'app\build\outputs\bundle\release\app-release.aab' }
            elseif ($Release) { 'app\build\outputs\apk\release\app-release.apk' }
            else { 'app\build\outputs\apk\debug\app-debug.apk' }
  New-Item -ItemType Directory -Force ..\livrables | Out-Null
  $ext = [IO.Path]::GetExtension($sortie)
  $dest = "..\livrables\Madrassa-$VersionName-$VersionCode$(if ($signe) { '' } else { '-test' })$ext"
  Copy-Item $sortie $dest -Force
  Write-Host "Prêt : $(Resolve-Path $dest)" -ForegroundColor Green
} finally {
  Pop-Location
}

# APK signé : il devient AUTOMATIQUEMENT celui que le site propose au téléchargement (15/11),
# puis on redéploie et on vérifie que le fichier en ligne est bien le nouveau (empreinte SHA-256).
if ($Release -and -not $Bundle) {
  # $dest est relatif au dossier android (..\livrables\…) : on repart du chemin absolu du livrable,
  # et l'empreinte de référence est celle du LIVRABLE, pas de la copie (bug du 15/11 : fausse vérification)
  $livrable = Join-Path (Get-Location) ("livrables\" + (Split-Path $dest -Leaf))
  $local = (Get-FileHash $livrable -Algorithm SHA256 -ErrorAction Stop).Hash
  Copy-Item $livrable public\madrassa.apk -Force -ErrorAction Stop
  if ((Get-FileHash public\madrassa.apk -Algorithm SHA256).Hash -ne $local) { throw 'Copie de l''APK dans public\ ratée.' }
  npx vercel --prod --yes
  if ($LASTEXITCODE) { throw "APK prêt mais échec du déploiement : relancez « npx vercel --prod --yes »." }
  $site = ((Select-String -Path .env -Pattern '^VITE_APP_URL=(.+)$').Matches | Select-Object -First 1).Groups[1].Value.Trim().TrimEnd('/')
  if (-not $site) { throw 'VITE_APP_URL manquant dans .env : impossible de vérifier l''APK en ligne.' }
  $url = "$site/madrassa.apk"
  $tmp = Join-Path $env:TEMP 'madrassa-verif.apk'
  Invoke-WebRequest "$url`?v=$VersionCode" -OutFile $tmp -UseBasicParsing
  $enLigne = (Get-FileHash $tmp -Algorithm SHA256).Hash
  Remove-Item $tmp -Force
  if ($enLigne -ne $local) { throw "Le site sert encore un autre APK que la version $VersionName : vérifiez le déploiement." }
  Write-Host "Site à jour : $url = version $VersionName ($VersionCode), empreinte vérifiée." -ForegroundColor Green
}
