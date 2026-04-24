param(
    [switch]$Detach = $false,
    [switch]$Build = $false
)

$ErrorActionPreference = "Stop"

if ((-not (Test-Path -LiteralPath ".env")) -and (Test-Path -LiteralPath ".env.example")) {
    Copy-Item -Path ".env.example" -Destination ".env"
    Write-Host "Created .env from .env.example"
}

if ($Detach) {
    if ($Build) {
        docker compose up --build -d
    } else {
        docker compose up -d
    }
    Write-Host "Stack started in background."
    Write-Host "Frontend: http://localhost:5173"
    Write-Host "Backend API: http://localhost:8000/api"
    exit 0
}

if ($Build) {
    docker compose up --build
} else {
    docker compose up
}
