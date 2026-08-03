# Digital Farmer Bot - Production Dockerfile
FROM node:20-alpine

# Метаданные
LABEL maintainer="Digital Farmer Team"
LABEL description="Autonomous Minecraft farming bot with AI"

# Установка зависимостей для better-sqlite3
RUN apk add --no-cache python3 make g++

# Рабочая директория
WORKDIR /app

# Копирование package files
COPY package*.json ./

# Установка зависимостей
RUN npm ci --only=production

# Копирование исходного кода
COPY src ./src
COPY config ./config

# Создание директорий для данных и логов
RUN mkdir -p /app/data /app/logs

# Non-root user для безопасности
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 && \
    chown -R nodejs:nodejs /app
USER nodejs

# Порт Dashboard
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/health || exit 1

# Запуск
CMD ["node", "src/index.js"]
