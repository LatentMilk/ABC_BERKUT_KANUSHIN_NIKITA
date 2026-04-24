param(
    [switch]$Foreground = $false,
    [switch]$NoBuild = $false,
    [string]$RepoUrl = "https://github.com/LatentMilk/ABC_BERKUT_KANUSHIN_NIKITA.git",
    [string]$TargetDir = "ABC_BERKUT_KANUSHIN_NIKITA"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $TargetDir)) {
    Write-Host "Cloning $RepoUrl into $TargetDir..."
    git clone $RepoUrl $TargetDir
} else {
    Write-Host "Directory '$TargetDir' already exists. Using it."
}

Push-Location $TargetDir
try {
    if ((-not (Test-Path -LiteralPath ".env")) -and (Test-Path -LiteralPath ".env.example")) {
        Copy-Item -Path ".env.example" -Destination ".env"
        Write-Host "Created .env from .env.example"
    }

    $runScript = Join-Path (Get-Location) "run.ps1"
    if (-not (Test-Path -LiteralPath $runScript)) {
        throw "run.ps1 not found in $TargetDir"
    }

    $runArgs = @()
    if (-not $NoBuild) {
        $runArgs += "-Build"
    }
    if (-not $Foreground) {
        $runArgs += "-Detach"
    }

    Write-Host "Starting stack: .\run.ps1 $($runArgs -join ' ')"
    & $runScript @runArgs
}
finally {
    Pop-Location
}
