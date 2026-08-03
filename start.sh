#!/bin/bash

# Digital Farmer Bot Launcher
# Использование: ./start.sh

cd "$(dirname "$0")"

# Цвета
RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo -e "${CYAN}"
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║                                                              ║"
echo "║   🌾  DIGITAL FARMER BOT                                     ║"
echo "║                                                              ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

# Проверка Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}[ОШИБКА] Node.js не найден! Установите Node.js 18+${NC}"
    exit 1
fi

# Проверка зависимостей
if [ ! -d "node_modules" ]; then
    echo -e "${CYAN}[INFO] Установка зависимостей...${NC}"
    npm install
    if [ $? -ne 0 ]; then
        echo -e "${RED}[ОШИБКА] Не удалось установить зависимости${NC}"
        exit 1
    fi
fi

# Запуск лаунчера
echo -e "${CYAN}[INFO] Запуск лаунчера...${NC}"
echo ""
node launcher.js

if [ $? -ne 0 ]; then
    echo ""
    echo -e "${RED}[ОШИБКА] Лаунчер завершился с ошибкой${NC}"
    exit 1
fi
