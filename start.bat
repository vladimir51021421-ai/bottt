@echo off
chcp 65001 >nul
title Digital Farmer Bot Launcher
cd /d "%~dp0"

echo.
echo  ╔══════════════════════════════════════════════════════════════╗
echo  ║                                                              ║
echo  ║   🌾  DIGITAL FARMER BOT                                     ║
echo  ║                                                              ║
echo  ╚══════════════════════════════════════════════════════════════╝
echo.

REM Проверка Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo  [ОШИБКА] Node.js не найден! Установите Node.js 18+
    pause
    exit /b 1
)

REM Проверка зависимостей
if not exist "node_modules" (
    echo  [INFO] Установка зависимостей...
    call npm install
    if %errorlevel% neq 0 (
        echo  [ОШИБКА] Не удалось установить зависимости
        pause
        exit /b 1
    )
)

REM Запуск лаунчера
echo  [INFO] Запуск лаунчера...
echo.
node launcher.js

if %errorlevel% neq 0 (
    echo.
    echo  [ОШИБКА] Лаунчер завершился с ошибкой
    pause
)
