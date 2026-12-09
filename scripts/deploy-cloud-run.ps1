<#
.SYNOPSIS
  ReclaimAI — One-Command Google Cloud Run Deployment (Windows PowerShell)
.EXAMPLE
  $env:GCP_PROJECT_ID = "my-hackathon-project"
  $env:GEMINI_API_KEY = "AIza..."
  .\scripts\deploy-cloud-run.ps1
#>
param(
  [string]$ProjectId = $env:GCP_PROJECT_ID,
  [string]$Region = $(if ($env:GCP_REGION) { $env:GCP_REGION } else { "asia-south1" }),
  [string]$ServiceName = $(if ($env:CLOUD_RUN_SERVICE) { $env:CLOUD_RUN_SERVICE } else { "reclaimai" })
)

if (-not $ProjectId) {
  Write-Error "Please pass -ProjectId <your-gcp-project-id> or set `$env:GCP_PROJECT_ID."
  exit 1
}

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  Write-Error "Google Cloud CLI (gcloud) is not installed. Install from https://cloud.google.com/sdk/docs/install"
  exit 1
}

function New-RandomHex([int]$Bytes = 32) {
  $buf = New-Object byte[] $Bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
  return ($buf | ForEach-Object { $_.ToString("x2") }) -join ""
}

$jwtSecret = if ($env:JWT_SECRET) { $env:JWT_SECRET } else { New-RandomHex 32 }
$vaultKey  = if ($env:VAULT_ENCRYPTION_KEY) { $env:VAULT_ENCRYPTION_KEY } else { New-RandomHex 32 }

$envPairs = @(
  "NODE_ENV=production",
  "SERVE_FRONTEND=true",
  "GEMINI_MODEL=$(if ($env:GEMINI_MODEL) { $env:GEMINI_MODEL } else { 'gemini-2.5-flash' })",
  "JWT_SECRET=$jwtSecret",
  "VAULT_ENCRYPTION_KEY=$vaultKey"
)
if ($env:GEMINI_API_KEY)  { $envPairs += "GEMINI_API_KEY=$($env:GEMINI_API_KEY)" }
if ($env:DATABASE_URL)    { $envPairs += "DATABASE_URL=$($env:DATABASE_URL)"; $envPairs += "DATABASE_SSL=true" }
if ($env:GCS_BUCKET_NAME) { $envPairs += "GCS_BUCKET_NAME=$($env:GCS_BUCKET_NAME)"; $envPairs += "GCP_PROJECT_ID=$ProjectId" }

gcloud config set project $ProjectId
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

$deployArgs = @(
  "run", "deploy", $ServiceName,
  "--source", ".",
  "--region", $Region,
  "--platform", "managed",
  "--allow-unauthenticated",
  "--port", "8080",
  "--memory", "1Gi",
  "--cpu", "1",
  "--set-env-vars", ($envPairs -join ",")
)

if ($env:CLOUD_SQL_CONNECTION_NAME) {
  $deployArgs += "--add-cloudsql-instances=$($env:CLOUD_SQL_CONNECTION_NAME)"
}

& gcloud @deployArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$url = gcloud run services describe $ServiceName --region $Region --format="value(status.url)"
Write-Host "`nReclaimAI deployed successfully!" -ForegroundColor Green
Write-Host "  Public URL : $url"
Write-Host "  Health API : $url/api/health"
