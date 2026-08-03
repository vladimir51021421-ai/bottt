# =============================================================================
# Digital Farmer Bot - Terraform Outputs
# =============================================================================

# --- Общие ---

output "cloud_provider" {
  description = "Используемый облачный провайдер"
  value       = var.cloud_provider
}

output "environment" {
  description = "Окружение"
  value       = var.environment
}

# --- AWS ---

output "aws_instance_id" {
  description = "AWS EC2 Instance ID"
  value       = var.cloud_provider == "aws" ? aws_instance.bot_server[0].id : null
}

output "aws_public_ip" {
  description = "AWS Elastic IP"
  value       = var.cloud_provider == "aws" ? aws_eip.bot_eip[0].public_ip : null
}

output "aws_dashboard_url" {
  description = "URL Dashboard (AWS)"
  value       = var.cloud_provider == "aws" ? "http://${aws_eip.bot_eip[0].public_ip}:3001" : null
}

# --- GCP ---

output "gcp_instance_name" {
  description = "GCP Compute Instance Name"
  value       = var.cloud_provider == "gcp" ? google_compute_instance.bot_server[0].name : null
}

output "gcp_public_ip" {
  description = "GCP External IP"
  value       = var.cloud_provider == "gcp" ? google_compute_instance.bot_server[0].network_interface[0].access_config[0].nat_ip : null
}

output "gcp_dashboard_url" {
  description = "URL Dashboard (GCP)"
  value       = var.cloud_provider == "gcp" ? "http://${google_compute_instance.bot_server[0].network_interface[0].access_config[0].nat_ip}:3001" : null
}

# --- DigitalOcean ---

output "do_droplet_id" {
  description = "DigitalOcean Droplet ID"
  value       = var.cloud_provider == "digitalocean" ? digitalocean_droplet.bot_server[0].id : null
}

output "do_public_ip" {
  description = "DigitalOcean Droplet IP"
  value       = var.cloud_provider == "digitalocean" ? digitalocean_droplet.bot_server[0].ipv4_address : null
}

output "do_dashboard_url" {
  description = "URL Dashboard (DigitalOcean)"
  value       = var.cloud_provider == "digitalocean" ? "http://${digitalocean_droplet.bot_server[0].ipv4_address}:3001" : null
}

# --- Docker ---

output "docker_container_id" {
  description = "Docker Container ID"
  value       = var.cloud_provider == "docker" ? docker_container.bot[0].id : null
}

output "docker_dashboard_url" {
  description = "URL Dashboard (Docker)"
  value       = var.cloud_provider == "docker" ? "http://localhost:3001" : null
}

# --- Универсальный вывод ---

output "dashboard_url" {
  description = "URL Dashboard (универсальный)"
  value = coalesce(
    var.cloud_provider == "aws" ? "http://${aws_eip.bot_eip[0].public_ip}:3001" : null,
    var.cloud_provider == "gcp" ? "http://${google_compute_instance.bot_server[0].network_interface[0].access_config[0].nat_ip}:3001" : null,
    var.cloud_provider == "digitalocean" ? "http://${digitalocean_droplet.bot_server[0].ipv4_address}:3001" : null,
    var.cloud_provider == "docker" ? "http://localhost:3001" : null,
    "http://localhost:3001"
  )
}

output "ssh_command" {
  description = "SSH команда для подключения к серверу"
  value = coalesce(
    var.cloud_provider == "aws" ? "ssh ec2-user@${aws_eip.bot_eip[0].public_ip}" : null,
    var.cloud_provider == "gcp" ? "gcloud compute ssh ${google_compute_instance.bot_server[0].name} --zone=${var.gcp_zone}" : null,
    var.cloud_provider == "digitalocean" ? "ssh root@${digitalocean_droplet.bot_server[0].ipv4_address}" : null,
    "N/A (Docker local)"
  )
}
