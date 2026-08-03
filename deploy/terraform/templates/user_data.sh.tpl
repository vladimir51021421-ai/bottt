#!/bin/bash
set -euo pipefail

# =============================================================================
# Digital Farmer Bot - Cloud-Init / User Data Script
# Устанавливает Docker, скачивает образ и запускает контейнер
# =============================================================================

APP_NAME="${app_name}"
DOCKER_IMAGE="${docker_image}"
APP_DIR="/app"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log "Starting $APP_NAME provisioning..."

# --- Установка Docker ---
if ! command -v docker &> /dev/null; then
  log "Installing Docker..."
  if command -v apt-get &> /dev/null; then
    apt-get update
    apt-get install -y docker.io
  elif command -v yum &> /dev/null; then
    yum install -y docker
  elif command -v dnf &> /dev/null; then
    dnf install -y docker
  fi
  systemctl enable docker
  systemctl start docker
  log "Docker installed"
else
  log "Docker already installed"
fi

# --- Создание директорий ---
mkdir -p "$APP_DIR/data"
mkdir -p "$APP_DIR/logs"

# --- Запись переменных окружения ---
log "Writing environment variables..."
cat > "$APP_DIR/.env" << 'ENVEOF'
NODE_ENV=production
ENVEOF

${container_env}

log "Environment file created"

# --- Pull образа ---
log "Pulling Docker image: $DOCKER_IMAGE"
docker pull "$DOCKER_IMAGE" || log "WARN: Failed to pull image, will try to run anyway"

# --- Остановка существующего контейнера ---
if docker ps -a --format '{{.Names}}' | grep -q "^$APP_NAME$"; then
  log "Stopping existing container..."
  docker stop "$APP_NAME" || true
  docker rm "$APP_NAME" || true
fi

# --- Запуск контейнера ---
log "Starting container..."
docker run -d \
  --name "$APP_NAME" \
  --restart unless-stopped \
  --env-file "$APP_DIR/.env" \
  -p 3001:3001 \
  -p 9090:9090 \
  -v "$APP_DIR/data:/app/data" \
  -v "$APP_DIR/logs:/app/logs" \
  --health-cmd="wget --no-verbose --tries=1 --spider http://localhost:3001/health || exit 1" \
  --health-interval=30s \
  --health-timeout=10s \
  --health-retries=3 \
  --health-start-period=40s \
  "$DOCKER_IMAGE"

log "Container started: $(docker ps --filter name=$APP_NAME --format '{{.ID}}')"
log "Dashboard available at http://$(curl -s ifconfig.me 2>/dev/null || echo 'SERVER_IP'):3001"
log "Provisioning complete!"
