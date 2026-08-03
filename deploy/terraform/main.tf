# =============================================================================
# Digital Farmer Bot - Terraform Infrastructure
# Поддерживаемые провайдеры: AWS, GCP, DigitalOcean, Docker (local)
# Выбор провайдера через переменную cloud_provider
# =============================================================================

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    google = {
      source  = "hashicorp/google"
      version = "~> 5.0"
    }
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.0"
    }
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 3.0"
    }
  }

  # Remote state (раскомментировать для production)
  # backend "s3" {
  #   bucket = "digital-farmer-terraform-state"
  #   key    = "bot/terraform.tfstate"
  #   region = "us-east-1"
  # }
}

# =============================================================================
# Локальные переменные
# =============================================================================

locals {
  app_name    = "digital-farmer"
  environment = var.environment
  image_tag   = var.docker_image_tag

  common_tags = {
    Project     = local.app_name
    Environment = local.environment
    ManagedBy   = "terraform"
  }

  # Порты
  dashboard_port = 3001
  metrics_port   = 9090

  # Контейнер env
  container_env = [
    "NODE_ENV=production",
    "LOG_LEVEL=${var.log_level}",
    "MINECRAFT_HOST=${var.minecraft_host}",
    "MINECRAFT_PORT=${var.minecraft_port}",
    "MINECRAFT_USERNAME=${var.minecraft_username}",
    "MINECRAFT_VERSION=${var.minecraft_version}",
    "DASHBOARD_PORT=${local.dashboard_port}",
    "REDIS_URL=${var.redis_url}",
    "LLM_API_URL=${var.llm_api_url}",
    "LLM_API_KEY=${var.llm_api_key}",
    "TELEGRAM_BOT_TOKEN=${var.telegram_bot_token}",
    "TELEGRAM_CHAT_ID=${var.telegram_chat_id}",
    "DISCORD_WEBHOOK_URL=${var.discord_webhook_url}"
  ]
}

# =============================================================================
# AWS Provider
# =============================================================================

provider "aws" {
  count  = var.cloud_provider == "aws" ? 1 : 0
  region = var.aws_region

  default_tags {
    tags = local.common_tags
  }
}

# --- AWS: VPC ---
resource "aws_vpc" "bot_vpc" {
  count                = var.cloud_provider == "aws" ? 1 : 0
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true

  tags = { Name = "${local.app_name}-vpc" }
}

resource "aws_subnet" "bot_subnet" {
  count                   = var.cloud_provider == "aws" ? 1 : 0
  vpc_id                  = aws_vpc.bot_vpc[0].id
  cidr_block              = "10.0.1.0/24"
  map_public_ip_on_launch = true
  availability_zone       = "${var.aws_region}a"

  tags = { Name = "${local.app_name}-subnet" }
}

resource "aws_internet_gateway" "bot_igw" {
  count  = var.cloud_provider == "aws" ? 1 : 0
  vpc_id = aws_vpc.bot_vpc[0].id

  tags = { Name = "${local.app_name}-igw" }
}

resource "aws_route_table" "bot_rt" {
  count  = var.cloud_provider == "aws" ? 1 : 0
  vpc_id = aws_vpc.bot_vpc[0].id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.bot_igw[0].id
  }

  tags = { Name = "${local.app_name}-rt" }
}

resource "aws_route_table_association" "bot_rta" {
  count          = var.cloud_provider == "aws" ? 1 : 0
  subnet_id      = aws_subnet.bot_subnet[0].id
  route_table_id = aws_route_table.bot_rt[0].id
}

# --- AWS: Security Group ---
resource "aws_security_group" "bot_sg" {
  count       = var.cloud_provider == "aws" ? 1 : 0
  name_prefix = "${local.app_name}-sg"
  vpc_id      = aws_vpc.bot_vpc[0].id

  # Dashboard
  ingress {
    from_port   = local.dashboard_port
    to_port     = local.dashboard_port
    protocol    = "tcp"
    cidr_blocks = var.allowed_cidr_blocks
    description = "Dashboard HTTP"
  }

  # Prometheus metrics
  ingress {
    from_port   = local.metrics_port
    to_port     = local.metrics_port
    protocol    = "tcp"
    cidr_blocks = var.allowed_cidr_blocks
    description = "Prometheus metrics"
  }

  # SSH
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = var.allowed_cidr_blocks
    description = "SSH access"
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${local.app_name}-sg" }
}

# --- AWS: EC2 Instance ---
resource "aws_instance" "bot_server" {
  count                  = var.cloud_provider == "aws" ? 1 : 0
  ami                    = var.aws_ami_id != "" ? var.aws_ami_id : data.aws_ami.amazon_linux[0].id
  instance_type          = var.aws_instance_type
  subnet_id              = aws_subnet.bot_subnet[0].id
  vpc_security_group_ids = [aws_security_group.bot_sg[0].id]
  key_name               = var.aws_key_pair_name != "" ? var.aws_key_pair_name : null

  root_block_device {
    volume_size = var.disk_size_gb
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = base64encode(templatefile("${path.module}/templates/user_data.sh.tpl", {
    docker_image  = "${var.docker_registry}/${local.app_name}:${local.image_tag}"
    container_env = join("\n", [for e in local.container_env : "echo '${e}' >> /app/.env"])
    app_name      = local.app_name
  }))

  tags = { Name = "${local.app_name}-server" }

  lifecycle {
    create_before_destroy = true
  }
}

data "aws_ami" "amazon_linux" {
  count       = var.cloud_provider == "aws" && var.aws_ami_id == "" ? 1 : 0
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# --- AWS: Elastic IP ---
resource "aws_eip" "bot_eip" {
  count    = var.cloud_provider == "aws" ? 1 : 0
  instance = aws_instance.bot_server[0].id
  domain   = "vpc"

  tags = { Name = "${local.app_name}-eip" }
}

# =============================================================================
# GCP Provider
# =============================================================================

provider "google" {
  count   = var.cloud_provider == "gcp" ? 1 : 0
  project = var.gcp_project_id
  region  = var.gcp_region
  zone    = var.gcp_zone
}

# --- GCP: Firewall ---
resource "google_compute_firewall" "bot_fw" {
  count   = var.cloud_provider == "gcp" ? 1 : 0
  name    = "${local.app_name}-fw"
  network = "default"

  allow {
    protocol = "tcp"
    ports    = [tostring(local.dashboard_port), tostring(local.metrics_port), "22"]
  }

  source_ranges = var.allowed_cidr_blocks
  target_tags   = [local.app_name]
}

# --- GCP: Compute Instance ---
resource "google_compute_instance" "bot_server" {
  count        = var.cloud_provider == "gcp" ? 1 : 0
  name         = "${local.app_name}-server"
  machine_type = var.gcp_machine_type
  zone         = var.gcp_zone

  tags = [local.app_name]

  boot_disk {
    initialize_params {
      image = "cos-cloud/cos-stable"
      size  = var.disk_size_gb
    }
  }

  network_interface {
    network = "default"
    access_config {
      # Ephemeral public IP
    }
  }

  metadata = {
    "gce-container-declaration" = yamlencode({
      spec = {
        containers = [{
          name  = local.app_name
          image = "${var.docker_registry}/${local.app_name}:${local.image_tag}"
          env   = [for e in local.container_env : {
            name  = split("=", e)[0]
            value = join("=", slice(split("=", e), 1, length(split("=", e))))
          }]
          volumeMounts = [{
            name      = "data"
            mountPath = "/app/data"
          }]
        }]
        volumes = [{
          name = "data"
          hostPath = { path = "/var/lib/${local.app_name}" }
        }]
        restartPolicy = "Always"
      }
    })
  }

  labels = local.common_tags
}

# =============================================================================
# DigitalOcean Provider
# =============================================================================

provider "digitalocean" {
  count = var.cloud_provider == "digitalocean" ? 1 : 0
  token = var.do_token
}

# --- DO: Droplet ---
resource "digitalocean_droplet" "bot_server" {
  count    = var.cloud_provider == "digitalocean" ? 1 : 0
  name     = "${local.app_name}-server"
  region   = var.do_region
  size     = var.do_droplet_size
  image    = "docker-20-04"
  ssh_keys = var.do_ssh_key_ids

  user_data = templatefile("${path.module}/templates/user_data.sh.tpl", {
    docker_image  = "${var.docker_registry}/${local.app_name}:${local.image_tag}"
    container_env = join("\n", [for e in local.container_env : "echo '${e}' >> /app/.env"])
    app_name      = local.app_name
  })

  tags = [local.app_name, local.environment]
}

# --- DO: Firewall ---
resource "digitalocean_firewall" "bot_fw" {
  count       = var.cloud_provider == "digitalocean" ? 1 : 0
  name        = "${local.app_name}-fw"
  droplet_ids = [digitalocean_droplet.bot_server[0].id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = tostring(local.dashboard_port)
    source_addresses = var.allowed_cidr_blocks
  }

  inbound_rule {
    protocol         = "tcp"
    port_range       = tostring(local.metrics_port)
    source_addresses = var.allowed_cidr_blocks
  }

  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.allowed_cidr_blocks
  }

  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

# =============================================================================
# Docker Provider (local / remote Docker host)
# =============================================================================

provider "docker" {
  count = var.cloud_provider == "docker" ? 1 : 0
  host  = var.docker_host
}

# --- Docker: Volume ---
resource "docker_volume" "bot_data" {
  count = var.cloud_provider == "docker" ? 1 : 0
  name  = "${local.app_name}-data"
}

resource "docker_volume" "bot_logs" {
  count = var.cloud_provider == "docker" ? 1 : 0
  name  = "${local.app_name}-logs"
}

# --- Docker: Network ---
resource "docker_network" "bot_network" {
  count = var.cloud_provider == "docker" ? 1 : 0
  name  = "${local.app_name}-net"
}

# --- Docker: Container ---
resource "docker_container" "bot" {
  count   = var.cloud_provider == "docker" ? 1 : 0
  name    = local.app_name
  image   = docker_image.bot_image[0].image_id
  restart = "unless-stopped"

  env = local.container_env

  ports {
    internal = local.dashboard_port
    external = local.dashboard_port
  }

  ports {
    internal = local.metrics_port
    external = local.metrics_port
  }

  volumes {
    volume_name    = docker_volume.bot_data[0].name
    container_path = "/app/data"
  }

  volumes {
    volume_name    = docker_volume.bot_logs[0].name
    container_path = "/app/logs"
  }

  networks_advanced {
    name = docker_network.bot_network[0].name
  }

  healthcheck {
    test         = ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://localhost:${local.dashboard_port}/health"]
    interval     = "30s"
    timeout      = "10s"
    retries      = 3
    start_period = "40s"
  }

  labels {
    label = "project"
    value = local.app_name
  }

  labels {
    label = "environment"
    value = local.environment
  }
}

resource "docker_image" "bot_image" {
  count = var.cloud_provider == "docker" ? 1 : 0
  name  = "${var.docker_registry}/${local.app_name}:${local.image_tag}"

  build {
    context    = path.root
    dockerfile = "Dockerfile"
    tag        = ["${var.docker_registry}/${local.app_name}:${local.image_tag}"]
  }
}