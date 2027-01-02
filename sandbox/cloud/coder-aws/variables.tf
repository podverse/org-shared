variable "aws_region" {
  description = "AWS region for ephemeral EC2 Spot workspaces."
  type        = string
  default     = "us-east-1"
}

variable "availability_zone" {
  description = "Optional AWS availability zone. Empty picks the first default-VPC subnet."
  type        = string
  default     = ""
}

variable "vpc_id" {
  description = "Optional VPC id. Empty uses the account default VPC."
  type        = string
  default     = ""
}

variable "subnet_id" {
  description = "Optional subnet id (use a subnet with public egress or a NAT gateway). Empty picks the first default-VPC subnet."
  type        = string
  default     = ""
}

variable "instance_type" {
  description = "ARM64 Graviton Spot instance type. c7g.xlarge/m7g.xlarge are ~$0.04-$0.08/hr Spot in many regions."
  type        = string
  default     = "c7g.xlarge"
}

variable "ami_id" {
  description = "Optional Ubuntu ARM64 AMI override. Empty selects the latest Canonical Ubuntu 24.04 ARM64 image."
  type        = string
  default     = ""
}

variable "root_volume_size_gb" {
  description = "Ephemeral root EBS volume size in GiB."
  type        = number
  default     = 80
}

variable "sandbox_image" {
  description = "Exact Plan 01 org-sandbox OCI image published to a registry reachable by the cloud VM."
  type        = string
  default     = "ghcr.io/podverse/org-sandbox:latest"
}

variable "egress_proxy_image" {
  description = "Plan 01 org-sandbox egress allowlist proxy OCI image."
  type        = string
  default     = "ghcr.io/podverse/org-sandbox-egress-proxy:latest"
}

variable "sandbox_arch" {
  description = "Workspace instance and Coder agent architecture. Use arm64 for the default Graviton AMI/instance types; amd64 only with an x86 AMI and instance type override."
  type        = string
  default     = "arm64"

  validation {
    condition     = contains(["arm64", "amd64"], var.sandbox_arch)
    error_message = "sandbox_arch must be arm64 or amd64."
  }
}

variable "sandbox_uid" {
  description = "UID compiled into the org-sandbox OCI image (AGENT_UID build arg)."
  type        = number
  default     = 1000
}

variable "sandbox_gid" {
  description = "GID compiled into the org-sandbox OCI image (AGENT_GID build arg)."
  type        = number
  default     = 1000
}

variable "coder_url" {
  description = "Coder OSS control-plane URL (Tailscale-only k8s control plane at https://coder.podcastdj.com). Can also be supplied with CODER_URL."
  type        = string
  default     = ""
}

variable "tailscale_tailnet" {
  description = "Tailscale tailnet name (for example example.ts.net or org@example.com). Optional when the OAuth client has one tailnet."
  type        = string
  default     = ""
}

variable "tailscale_oauth_client_id" {
  description = "Tailscale OAuth client id allowed to create ephemeral tag:agent-sandbox auth keys."
  type        = string
  default     = ""
}

variable "tailscale_oauth_client_secret" {
  description = "Tailscale OAuth client secret. Prefer TAILSCALE_OAUTH_CLIENT_SECRET in the environment."
  type        = string
  sensitive   = true
  default     = ""
}

variable "tailscale_auth_key_expiry_seconds" {
  description = "Short lifetime for each ephemeral Tailscale auth key."
  type        = number
  default     = 3600
}

variable "openbao_host" {
  description = "OpenBao Tailscale-only host (openbao.podcastdj.com) allowed through the egress proxy and matched by the tag:agent-sandbox ACL. Empty leaves OpenBao unreachable from the cloud sandbox."
  type        = string
  default     = ""
}

variable "openbao_port" {
  description = "OpenBao HTTPS port reachable from cloud workspaces. Use 443 with the Kubernetes Service/openbao-tailscale endpoint (tailnet :443 -> OpenBao :8200); keep the tag:agent-sandbox ACL destination on tcp:443. The egress proxy allows HTTP 80/HTTPS 443."
  type        = number
  default     = 443
}

variable "default_repo" {
  description = "Default repo parameter for Coder workspace creation."
  type        = string
  default     = "podverse"
}

variable "default_branch" {
  description = "Default branch parameter for Coder workspace creation."
  type        = string
  default     = ""
}

variable "default_idle_timeout_minutes" {
  description = "Default idle auto-stop threshold shown in the Coder create form."
  type        = number
  default     = 20
}
