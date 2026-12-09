#!/usr/bin/env bash
# ==============================================================================
# ReclaimAI — One-Command Google Cloud Run Deployment (Bash / Cloud Shell)
# Prerequisites: gcloud CLI authenticated (`gcloud auth login`) & billing enabled.
# ==============================================================================
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:?Set GCP_PROJECT_ID before running}"
REGION="${GCP_REGION:-asia-south1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-reclaimai}"
GCS_BUCKET="${GCS_BUCKET_NAME:-}"
CLOUD_SQL_INSTANCE="${CLOUD_SQL_CONNECTION_NAME:-}"

echo "Deploying ReclaimAI to Google Cloud Run..."
echo "  Project : $PROJECT_ID"
echo "  Region  : $REGION"
echo "  Service : $SERVICE_NAME"

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com

# Generate ephemeral strong secrets ONLY if you are not using Secret Manager yet
JWT_SECRET_VAL="${JWT_SECRET:-$(openssl rand -hex 32)}"
VAULT_KEY_VAL="${VAULT_ENCRYPTION_KEY:-$(openssl rand -hex 32)}"

ENV_VARS="NODE_ENV=production,SERVE_FRONTEND=true,GEMINI_MODEL=${GEMINI_MODEL:-gemini-2.5-flash},JWT_SECRET=${JWT_SECRET_VAL},VAULT_ENCRYPTION_KEY=${VAULT_KEY_VAL}"
if [[ -n "${GEMINI_API_KEY:-}" ]]; then
  ENV_VARS="${ENV_VARS},GEMINI_API_KEY=${GEMINI_API_KEY}"
fi
if [[ -n "${DATABASE_URL:-}" ]]; then
  ENV_VARS="${ENV_VARS},DATABASE_URL=${DATABASE_URL},DATABASE_SSL=${DATABASE_SSL:-true}"
fi
if [[ -n "$GCS_BUCKET" ]]; then
  ENV_VARS="${ENV_VARS},GCS_BUCKET_NAME=${GCS_BUCKET},GCP_PROJECT_ID=${PROJECT_ID}"
fi

EXTRA_FLAGS=()
if [[ -n "$CLOUD_SQL_INSTANCE" ]]; then
  EXTRA_FLAGS+=(--add-cloudsql-instances="$CLOUD_SQL_INSTANCE")
  ENV_VARS="${ENV_VARS},CLOUD_SQL_CONNECTION_NAME=${CLOUD_SQL_INSTANCE}"
fi

gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 10 \
  --set-env-vars "$ENV_VARS" \
  "${EXTRA_FLAGS[@]}"

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format='value(status.url)')"
echo ""
echo "Deployment complete!"
echo "  Public URL : ${SERVICE_URL}"
echo "  Health API : ${SERVICE_URL}/api/health"
