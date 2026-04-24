param(
    [switch]$Detach = $false,
    [switch]$Build = $false
)

$ErrorActionPreference = "Stop"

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
