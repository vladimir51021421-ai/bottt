# =============================================================================
# Digital Farmer Bot - Terraform Variables
# =============================================================================

# --- Общие ---

variable "cloud_provider" {
  description = "Облачный провайдер: aws, gcp, digitalocean, docker"
  type        = string
  default     = "docker"

  validation {
    condition     = contains(["aws", "gcp", "digitalocean", "docker"], var.cloud_provider)
    error_message = "cloud_provider must be one of: aws, gcp, digitalocean, docker."
  }
}

variable "environment" {
  description = "Окружение (dev, staging, production)"
  type        = string
  default     = "production"

  validation {
    condition     = contains(["dev", "staging", "production"], var.environment)
    error_message = "environment must be one of: dev, staging, production."
  }
}

variable "docker_registry" {
  description = "Docker registry для образа бота"
  type        = string
  default     = "ghcr.io/digital-farmer"
}

variable "docker_image_tag" {
  description = "Тег Docker-образа"
  type        = string
  default     = "latest"
}

variable "log_level" {
  description = "Уровень логирования (debug, info, warn, error)"
  type        = string
  default     = "info"
}

variable "disk_size_gb" {
  description = "Размер диска в GB"
  type        = number
  default     = 30
}

variable "allowed_cidr_blocks" {
  description = "CIDR-блоки с доступом к сервисам"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

# --- Minecraft ---

variable "minecraft_host" {
  description = "Адрес Minecraft-сервера"
  type        = string
  default     = "localhost"
}

variable "minecraft_port" {
  description = "Порт Minecraft-сервера"
  type        = number
  default     = 25565
}

variable "minecraft_username" {
  description = "Имя бота в Minecraft"
  type        = string
  default     = "DigitalFarmer"
}

variable "minecraft_version" {
  description = "Версия Minecraft"
  type        = string
  default     = "1.20.4"
}

# --- Redis ---

variable "redis_url" {
  description = "URL Redis для кэширования (пустая строка = in-memory fallback)"
  type        = string
  default     = ""
  sensitive   = true
}

# --- LLM ---

variable "llm_api_url" {
  description = "URL LLM API (LM Studio / OpenAI-compatible)"
  type        = string
  default     = "http://localhost:1234/v1"
}

variable "llm_api_key" {
  description = "API-ключ LLM"
  type        = string
  default     = ""
  sensitive   = true
}

# --- Мониторинг ---

variable "telegram_bot_token" {
  description = "Telegram Bot Token для уведомлений"
  type        = string
  default     = ""
  sensitive   = true
}

variable "telegram_chat_id" {
  description = "Telegram Chat ID для уведомлений"
  type        = string
  default     = ""
  sensitive   = true
}

variable "discord_webhook_url" {
  description = "Discord Webhook URL для уведомлений"
  type        = string
  default     = ""
  sensitive   = true
}

# --- AWS ---

variable "aws_region" {
  description = "AWS регион"
  type        = string
  default     = "us-east-1"
}

variable "aws_instance_type" {
  description = "AWS EC2 instance type"
  type        = string
  default     = "t3.medium"
}

variable "aws_ami_id" {
  description = "AWS AMI ID (пустая строка = latest Amazon Linux 2023)"
  type        = string
  default     = ""
}

variable "aws_key_pair_name" {
  description = "AWS Key Pair для SSH"
  type        = string
  default     = ""
}

# --- GCP ---

variable "gcp_project_id" {
  description = "GCP Project ID"
  type        = string
  default     = ""
}

variable "gcp_region" {
  description = "GCP регион"
  type        = string
  default     = "us-central1"
}

variable "gcp_zone" {
  description = "GCP зона"
  type        = string
  default     = "us-central1-a"
}

variable "gcp_machine_type" {
  description = "GCP machine type"
  type        = string
  default     = "e2-medium"
}

# --- DigitalOcean ---

variable "do_token" {
  description = "DigitalOcean API Token"
  type        = string
  default     = ""
  sensitive   = true
}

variable "do_region" {
  description = "DigitalOcean регион"
  type        = string
  default     = "fra1"
}

variable "do_droplet_size" {
  description = "DigitalOcean droplet size"
  type        = string
  default     = "s-2vcpu-4gb"
}

variable "do_ssh_key_ids" {
  description = "DigitalOcean SSH Key IDs"
  type        = list(string)
  default     = []
}

# --- Docker ---

variable "docker_host" {
  description = "Docker daemon socket (unix:///var/run/docker.sock или tcp://host:2375)"
  type        = string
  default     = "unix:///var/run/docker.sock"
}
