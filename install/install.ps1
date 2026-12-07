# KornolQuest one-command installer for Windows (PowerShell 5.1 or newer).
#
# Downloads the latest KornolQuest release, drops the plugin into a
# Vencord or Equicord source checkout at src\userplugins\kornolquest,
# then builds the client and (for a fresh clone) injects it into Discord.
#
# Usage:
#   .\install.ps1 [-Client vencord|equicord] [-Dir PATH]
#                 [-Update] [-Yes] [-Uninstall]
#
# Environment overrides:
#   KORNOLQUEST_CLIENT_DIR  client checkout to use when -Dir is not given
#   KORNOLQUEST_ZIP_URL     download the plugin zip from this URL instead
#   KORNOLQUEST_ZIP_FILE    use this local zip file instead of downloading
#
# No administrator rights are needed or used. Re-running is safe.

[CmdletBinding()]
param(
    [ValidateSet("vencord", "equicord")]
    [string]$Client = "vencord",
    [string]$Dir = "",
    [switch]$Update,
    [switch]$Yes,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch { }

$Repo = "Talya1412/completeDiscordQuest"
$RepoUrl = "https://github.com/$Repo"
$RepoGit = "https://github.com/$Repo.git"
$AssetName = "kornolquest.zip"
$PluginName = "kornolquest"

if ($Client -eq "vencord") {
    $ClientRepo = "https://github.com/Vendicated/Vencord.git"
    $ClientLabel = "Vencord"
    $OtherLabel = "Equicord"
} else {
    $ClientRepo = "https://github.com/Equicord/Equicord.git"
    $ClientLabel = "Equicord"
    $OtherLabel = "Vencord"
}

function Step([string]$Text) {
    Write-Host ""
    Write-Host "==> $Text"
}

function Fail([string]$Text) {
    Write-Host "Error: $Text" -ForegroundColor Red
    exit 1
}

function Test-Command([string]$Name) {
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Confirm-Prompt([string]$Question) {
    if ($Yes) { return $true }
    try {
        $reply = Read-Host "$Question [Y/n]"
    } catch {
        # Non-interactive host: default to yes, like the bash installer.
        return $true
    }
    if ($reply -eq "" -or $reply -match "^(y|yes)$") { return $true }
    return $false
}

# A directory counts as a client checkout when it has a package.json
# and a src folder, like the Vencord and Equicord source trees.
function Test-Checkout([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return $false }
    return (Test-Path (Join-Path $Path "package.json")) -and
           (Test-Path (Join-Path $Path "src"))
}

function Find-Checkout {
    if ($Dir -ne "") {
        if (Test-Checkout $Dir) { return $Dir }
        return $null
    }
    if ($env:KORNOLQUEST_CLIENT_DIR -and (Test-Checkout $env:KORNOLQUEST_CLIENT_DIR)) {
        return $env:KORNOLQUEST_CLIENT_DIR
    }
    $candidates = @(
        (Join-Path $HOME $ClientLabel),
        (Join-Path $HOME $Client),
        (Join-Path $HOME "src\$ClientLabel"),
        (Join-Path $HOME "Documents\$ClientLabel"),
        (Join-Path $HOME $OtherLabel)
    )
    foreach ($c in $candidates) {
        if (Test-Checkout $c) { return $c }
    }
    return $null
}

# ------------------------------------------------------------ uninstall

if ($Uninstall) {
    $target = Find-Checkout
    if (-not $target) {
        Fail "No client checkout found. Pass -Dir PATH so I know where to uninstall from."
    }
    $dest = Join-Path $target "src\userplugins\$PluginName"
    if (Test-Path $dest) {
        Remove-Item $dest -Recurse -Force
        Write-Host "Removed $dest"
    } else {
        Write-Host "KornolQuest is not installed in $target (nothing to remove)."
    }
    Write-Host ""
    Write-Host "To finish the uninstall, rebuild and reinject the client:"
    Write-Host "  cd `"$target`"; pnpm build; pnpm inject"
    exit 0
}

# ---------------------------------------------------------- prerequisites

Step "Checking prerequisites"

if (-not (Test-Command "git")) {
    Fail "git was not found. Install git first: https://git-scm.com/downloads"
}

if (-not (Test-Command "node")) {
    Fail "Node.js was not found. Install Node.js 18 or newer: https://nodejs.org"
}
$nodeVersion = (& node -v) -replace "^v", ""
$nodeMajor = 0
if (-not [int]::TryParse(($nodeVersion -split "\.")[0], [ref]$nodeMajor)) {
    Fail "Could not read the Node.js version (got: $nodeVersion)."
}
if ($nodeMajor -lt 18) {
    Fail "Node.js 18 or newer is required (found v$nodeMajor). Update Node.js: https://nodejs.org"
}
Write-Host "Node.js v$nodeVersion OK"

if (-not (Test-Command "pnpm")) {
    Write-Host "Warning: pnpm was not found." -ForegroundColor Yellow
    if (Test-Command "corepack") {
        if (Confirm-Prompt "Enable pnpm through corepack (ships with Node.js)?") {
            try { & corepack enable | Out-Null } catch { }
            try { & corepack prepare pnpm@latest --activate | Out-Null } catch { }
        }
    }
    if (-not (Test-Command "pnpm")) {
        Fail "pnpm is required but was not found. Install it from https://pnpm.io/installation and run this script again."
    }
}
Write-Host "pnpm $(& pnpm --version) OK"

# ------------------------------------------------------- find or clone

Step "Locating the $ClientLabel checkout"

$target = Find-Checkout
$freshClone = $false

if (-not $target) {
    if ($Dir -ne "") {
        Fail "-Dir $Dir does not look like a $ClientLabel source checkout (no package.json and src folder)."
    }
    if ($Update) {
        Fail "No client checkout found, so there is nothing to update. Run the installer without -Update first."
    }
    $target = Join-Path $HOME $ClientLabel
    if (Confirm-Prompt "No $ClientLabel checkout found. Clone it into $target now?") {
        Write-Host "Cloning $ClientLabel (shallow) into $target"
        & git clone --depth 1 $ClientRepo $target
        if ($LASTEXITCODE -ne 0) {
            Fail "git clone of $ClientLabel failed. Check your connection and try again."
        }
        $freshClone = $true
    } else {
        Fail "A client checkout is required. Clone $ClientLabel yourself, then re-run with -Dir PATH."
    }
}
Write-Host "Using checkout: $target"

$userpluginsDir = Join-Path $target "src\userplugins"
if (-not (Test-Path $userpluginsDir)) {
    New-Item -ItemType Directory -Path $userpluginsDir -Force | Out-Null
}
$pluginDest = Join-Path $userpluginsDir $PluginName

$tempRoot = $env:TEMP
if (-not $tempRoot) { $tempRoot = [System.IO.Path]::GetTempPath() }
$workDir = Join-Path $tempRoot ("kornolquest-install-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $workDir -Force | Out-Null

try {
    # ----------------------------------------------------- get the plugin

    Step "Getting the KornolQuest plugin"

    $zipPath = Join-Path $workDir $AssetName
    $pluginSrc = $null

    if ($env:KORNOLQUEST_ZIP_FILE) {
        if (-not (Test-Path $env:KORNOLQUEST_ZIP_FILE)) {
            Fail "KORNOLQUEST_ZIP_FILE points at a missing file: $env:KORNOLQUEST_ZIP_FILE"
        }
        Copy-Item $env:KORNOLQUEST_ZIP_FILE $zipPath
        Write-Host "Using local zip: $env:KORNOLQUEST_ZIP_FILE"
    } elseif ($env:KORNOLQUEST_ZIP_URL) {
        Write-Host "Downloading $env:KORNOLQUEST_ZIP_URL"
        try {
            Invoke-WebRequest -Uri $env:KORNOLQUEST_ZIP_URL -OutFile $zipPath
        } catch {
            Write-Host "Warning: zip download failed, falling back to a git clone of the repository." -ForegroundColor Yellow
            $zipPath = $null
        }
    } else {
        $zipUrl = $null
        try {
            $latest = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest"
            if ($latest.tag_name) {
                $zipUrl = "$RepoUrl/releases/download/$($latest.tag_name)/$AssetName"
            }
        } catch { }
        if (-not $zipUrl) {
            # GitHub redirects /releases/latest/download/<asset> to the newest release.
            $zipUrl = "$RepoUrl/releases/latest/download/$AssetName"
        }
        Write-Host "Downloading the latest release: $zipUrl"
        try {
            Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath
        } catch {
            Write-Host "Warning: zip download failed, falling back to a git clone of the repository." -ForegroundColor Yellow
            $zipPath = $null
        }
    }

    if ($zipPath -and (Test-Path $zipPath)) {
        $extractDir = Join-Path $workDir "extracted"
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
        if (Test-Path (Join-Path $extractDir "$PluginName\index.tsx")) {
            $pluginSrc = Join-Path $extractDir $PluginName
        } elseif (Test-Path (Join-Path $extractDir "index.tsx")) {
            $pluginSrc = $extractDir
        } else {
            Fail "The zip does not contain the KornolQuest plugin (no index.tsx found inside)."
        }
    } else {
        # Fallback: shallow clone of the plugin repository, copy the folder.
        $cloneDir = Join-Path $workDir "repo"
        Write-Host "Cloning $RepoGit (shallow)"
        & git clone --depth 1 $RepoGit $cloneDir
        if ($LASTEXITCODE -ne 0) {
            Fail "Both the zip download and the git clone fallback failed."
        }
        if (-not (Test-Path (Join-Path $cloneDir "$PluginName\index.tsx"))) {
            Fail "The cloned repository does not contain a $PluginName folder."
        }
        $pluginSrc = Join-Path $cloneDir $PluginName
    }

    # --------------------------------------------------------- install

    Step "Installing the plugin into $pluginDest"

    if (Test-Path $pluginDest) {
        Remove-Item $pluginDest -Recurse -Force
    }
    New-Item -ItemType Directory -Path $pluginDest -Force | Out-Null
    Copy-Item (Join-Path $pluginSrc "*") $pluginDest -Recurse -Force
    # Updater backup files from a previous self update do not belong in a build.
    Get-ChildItem $pluginDest -Recurse -Filter "*.bak" -File -ErrorAction SilentlyContinue |
        Remove-Item -Force -ErrorAction SilentlyContinue

    $fileCount = (Get-ChildItem $pluginDest -Recurse -File).Count
    $versionNote = ""
    $manifestPath = Join-Path $pluginDest "update.json"
    if (Test-Path $manifestPath) {
        try {
            $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
            if ($manifest.version) { $versionNote = " (KornolQuest v$($manifest.version))" }
        } catch { }
    }
    Write-Host "Installed $fileCount files$versionNote."

    # ----------------------------------------------------------- build

    Step "Building $ClientLabel"

    Push-Location $target
    try {
        if (-not (Test-Path (Join-Path $target "node_modules"))) {
            Write-Host "Installing client dependencies (pnpm install --frozen-lockfile)"
            & pnpm install --frozen-lockfile
            if ($LASTEXITCODE -ne 0) { & pnpm install }
            if ($LASTEXITCODE -ne 0) { Fail "pnpm install failed." }
        }

        & pnpm build
        if ($LASTEXITCODE -ne 0) { Fail "pnpm build failed. See the output above." }

        if ($freshClone) {
            Step "Injecting into Discord"
            & pnpm inject
            if ($LASTEXITCODE -eq 0) {
                Write-Host "Injected."
            } else {
                Write-Host "Warning: the inject step did not complete. Inject manually when Discord is closed:" -ForegroundColor Yellow
                Write-Host "  cd `"$target`"; pnpm inject"
            }
        }
    } finally {
        Pop-Location
    }
} finally {
    Remove-Item $workDir -Recurse -Force -ErrorAction SilentlyContinue
}

# ------------------------------------------------------------- summary

Write-Host ""
Write-Host "KornolQuest is installed. Final checklist:"
Write-Host "  1. Fully restart Discord (quit it, do not just close the window)."
Write-Host "  2. Open Discord Settings, then Plugins."
Write-Host "  3. Enable ServerListAPI."
Write-Host "  4. Enable KornolQuest and open its settings to taste."
Write-Host "  5. Vesktop users: the plugin lives in this $ClientLabel checkout;"
Write-Host "     follow the Vesktop notes in the KornolQuest README to point"
Write-Host "     Vesktop at the same build."
Write-Host "  6. To update later, run this script again with -Update."
Write-Host ""
Write-Host "Client mods may violate the Discord Terms of Service. Use at your own risk."
