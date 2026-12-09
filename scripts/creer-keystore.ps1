# Crée la clé de signature de PRODUCTION (à faire UNE SEULE FOIS).
# ⚠ Sans ce fichier et son mot de passe, plus aucune mise à jour de l'application n'est possible sur le Play Store
#   (sauf si la « signature d'application par Google Play » est activée — recommandé, voir docs/PLAY_STORE.md).
#   Sauvegardez-le hors de l'ordinateur (clé USB chiffrée + gestionnaire de mots de passe). Ne le mettez JAMAIS dans Git.
param([string]$Chemin = "$env:USERPROFILE\madrassa-keystore\madrassa-upload.jks", [string]$Alias = 'madrassa')
$ErrorActionPreference = 'Stop'
$keytool = 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe'
if (-not (Test-Path $keytool)) { throw 'keytool introuvable : installez Android Studio.' }
if (Test-Path $Chemin) { throw "Un keystore existe déjà : $Chemin (ne l'écrasez pas !)" }
New-Item -ItemType Directory -Force (Split-Path $Chemin) | Out-Null

# RSA 4096, validité 30 ans (exigence Play : au-delà de 2033)
& $keytool -genkeypair -v -keystore $Chemin -alias $Alias -keyalg RSA -keysize 4096 -validity 10950 `
  -dname 'CN=Madrassa, OU=Administration, O=Association Madrassa, C=FR'
if ($LASTEXITCODE) { throw 'Échec de keytool.' }

Write-Host "`nKeystore créé : $Chemin" -ForegroundColor Green
Write-Host 'Avant chaque build de publication, dans PowerShell :'
Write-Host "  `$env:MADRASSA_KEYSTORE = '$Chemin'"
Write-Host "  `$env:MADRASSA_KEY_ALIAS = '$Alias'"
Write-Host "  `$env:MADRASSA_KEYSTORE_PASSWORD = Read-Host -AsSecureString | ConvertFrom-SecureString -AsPlainText   # PowerShell 7"
Write-Host '  .\scripts\build-apk.ps1 -Bundle -VersionCode 1 -VersionName 1.0'
