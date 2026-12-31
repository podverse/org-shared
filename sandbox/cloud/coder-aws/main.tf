provider "aws" {
  region = var.aws_region
}

provider "coder" {
  url = var.coder_url != "" ? var.coder_url : null
}

provider "tailscale" {
  tailnet             = var.tailscale_tailnet != "" ? var.tailscale_tailnet : null
  oauth_client_id     = var.tailscale_oauth_client_id != "" ? var.tailscale_oauth_client_id : null
  oauth_client_secret = var.tailscale_oauth_client_secret != "" ? var.tailscale_oauth_client_secret : null
}

data "coder_provisioner" "me" {}
data "coder_workspace" "me" {}
data "coder_workspace_owner" "me" {}

data "coder_parameter" "repo" {
  name         = "repo"
  display_name = "Podverse org repository"
  description  = "Consumer repository profile (podverse, metaboost, or org-shared)."
  type         = "string"
  default      = var.default_repo
  mutable      = false
}

data "coder_parameter" "github_repo" {
  name         = "github_repo"
  display_name = "GitHub repository"
  description  = "owner/name cloned into /workspace using the host-minted App token."
  type         = "string"
  default      = "podverse/podverse"
  mutable      = false
}

data "coder_parameter" "branch" {
  name         = "branch"
  display_name = "Git branch"
  description  = "Feature branch cloned in the ephemeral workspace. Empty clones the default branch."
  type         = "string"
  default      = var.default_branch
  mutable      = false
}

data "coder_parameter" "sandbox_image" {
  name         = "sandbox_image"
  display_name = "Sandbox OCI image"
  description  = "Exact Plan 01 org-sandbox image reference."
  type         = "string"
  default      = var.sandbox_image
  mutable      = false
}

data "coder_parameter" "egress_proxy_image" {
  name         = "egress_proxy_image"
  display_name = "Egress proxy OCI image"
  type         = "string"
  default      = var.egress_proxy_image
  mutable      = false
}

data "coder_parameter" "git_author_name" {
  name         = "git_author_name"
  display_name = "Git author name"
  type         = "string"
  default      = "Podverse Agent"
  mutable      = false
}

data "coder_parameter" "git_author_email" {
  name         = "git_author_email"
  display_name = "Git author email"
  type         = "string"
  default      = "agent@users.noreply.github.com"
  mutable      = false
}

data "coder_parameter" "idle_timeout_minutes" {
  name         = "idle_timeout_minutes"
  display_name = "Idle auto-stop (minutes)"
  type         = "number"
  default      = tostring(var.default_idle_timeout_minutes)
  mutable      = false
}

data "coder_parameter" "extra_allowed_domains" {
  name         = "extra_allowed_domains"
  display_name = "Extra egress domains"
  description  = "Comma-separated exact FQDNs approved for this one session; never persisted."
  type         = "string"
  default      = ""
  mutable      = false
}

data "coder_parameter" "openbao_host" {
  name         = "openbao_host"
  display_name = "OpenBao tailnet host"
  description  = "OpenBao tailnet host reachable only through the tag:agent-sandbox Tailscale ACL."
  type         = "string"
  default      = var.openbao_host
  mutable      = false
}

resource "tailscale_tailnet_key" "workspace" {
  count         = data.coder_workspace.me.start_count
  reusable      = false
  ephemeral     = true
  preauthorized = true
  tags          = ["tag:agent-sandbox"]
  expiry        = var.tailscale_auth_key_expiry_seconds
  description   = "Ephemeral org-sandbox cloud workspace key"
}

data "aws_vpc" "default" {
  count   = var.vpc_id == "" ? 1 : 0
  default = true
}

locals {
  vpc_id = var.vpc_id != "" ? var.vpc_id : data.aws_vpc.default[0].id
}

data "aws_subnets" "selected" {
  count = var.subnet_id == "" ? 1 : 0
  filter {
    name   = "vpc-id"
    values = [local.vpc_id]
  }
  dynamic "filter" {
    for_each = var.availability_zone != "" ? [var.availability_zone] : []
    content {
      name   = "availability-zone"
      values = [filter.value]
    }
  }
}

locals {
  effective_subnet_id = var.subnet_id != "" ? var.subnet_id : data.aws_subnets.selected[0].ids[0]
}

data "aws_ami" "ubuntu_arm64" {
  count       = var.ami_id == "" ? 1 : 0
  most_recent = true
  owners      = ["099720109477"]
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-arm64-server-*"]
  }
  filter {
    name   = "architecture"
    values = ["arm64"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

locals {
  ami_id              = var.ami_id != "" ? var.ami_id : data.aws_ami.ubuntu_arm64[0].id
  openbao_addr        = var.openbao_host != "" ? "https://${var.openbao_host}:${var.openbao_port}" : ""
  proxy_extra_domains = join(",", compact([data.coder_parameter.extra_allowed_domains.value, var.openbao_host]))
  compose_file = templatefile("${path.module}/docker-compose.yml.tftpl", {
    sandbox_image         = data.coder_parameter.sandbox_image.value
    egress_proxy_image    = data.coder_parameter.egress_proxy_image.value
    extra_allowed_domains = local.proxy_extra_domains
    sandbox_uid           = var.sandbox_uid
    sandbox_gid           = var.sandbox_gid
    repo                  = data.coder_parameter.repo.value
    git_author_name       = data.coder_parameter.git_author_name.value
    git_author_email      = data.coder_parameter.git_author_email.value
    openbao_addr          = local.openbao_addr
  })
}

resource "aws_security_group" "workspace" {
  name_prefix = "org-sandbox-${data.coder_workspace.me.name}-"
  description = "No inbound ingress; outbound only for tailnet, registries, GitHub, and LLMs via the egress proxy"
  vpc_id      = local.vpc_id

  egress {
    description = "HTTPS, Tailscale, Coder, and registry egress"
    protocol    = "tcp"
    from_port   = 443
    to_port     = 443
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "HTTP package registries"
    protocol    = "tcp"
    from_port   = 80
    to_port     = 80
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Tailscale WireGuard"
    protocol    = "udp"
    from_port   = 41641
    to_port     = 41641
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name                             = "org-sandbox-${data.coder_workspace.me.name}"
    "org.podverse.sandbox"           = "cloud"
    "org.podverse.sandbox.repo"      = data.coder_parameter.repo.value
    "org.podverse.sandbox.workspace" = data.coder_workspace.me.name
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_instance" "workspace" {
  count = data.coder_workspace.me.start_count

  ami                         = local.ami_id
  instance_type               = var.instance_type
  subnet_id                   = local.effective_subnet_id
  vpc_security_group_ids      = [aws_security_group.workspace.id]
  associate_public_ip_address = true
  user_data_replace_on_change = true

  user_data = templatefile("${path.module}/cloud-init.sh.tftpl", {
    workspace_name     = data.coder_workspace.me.name
    coder_agent_init   = coder_agent.main.init_script
    tailscale_auth_key = tailscale_tailnet_key.workspace[0].key
    compose_b64        = base64encode(local.compose_file)
    sandbox_uid        = var.sandbox_uid
    sandbox_gid        = var.sandbox_gid
  })

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_size_gb
    encrypted             = true
    delete_on_termination = true
  }

  instance_market_options {
    market_type = "spot"
    spot_options {
      instance_interruption_behavior = "terminate"
      spot_instance_type             = "one-time"
    }
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "enabled"
  }

  tags = {
    Name                             = "org-sandbox-${data.coder_workspace.me.name}"
    "org.podverse.sandbox"           = "cloud"
    "org.podverse.sandbox.repo"      = data.coder_parameter.repo.value
    "org.podverse.sandbox.workspace" = data.coder_workspace.me.name
  }

  lifecycle {
    ignore_changes = [ami]
  }
}

resource "coder_agent" "main" {
  arch = data.coder_provisioner.me.arch
  os   = data.coder_provisioner.me.os
  auth = "token"

  startup_script = <<-EOT
    set -eu
    test -f /etc/org-sandbox/docker-compose.yml
    test "$(docker inspect -f '{{.State.Running}}' org-sandbox)" = "true"
    echo "org-sandbox cloud workspace ready"
  EOT

  env = {
    ORG_SANDBOX_REPO    = data.coder_parameter.repo.value
    ORG_SANDBOX_CLOUD   = "1"
    ORG_SANDBOX_OPENBAO = local.openbao_addr
  }
}

resource "coder_metadata" "workspace" {
  count       = data.coder_workspace.me.start_count
  resource_id = aws_instance.workspace[0].id
  item {
    key   = "instance_type"
    value = aws_instance.workspace[0].instance_type
  }
  item {
    key   = "spot"
    value = "one-time ephemeral (terminated on stop/teardown)"
  }
  item {
    key   = "sandbox_image"
    value = data.coder_parameter.sandbox_image.value
  }
  item {
    key   = "idle_timeout_minutes"
    value = data.coder_parameter.idle_timeout_minutes.value
  }
}



output "workspace_name" {
  description = "Coder workspace name for this ephemeral cloud sandbox"
  value       = data.coder_workspace.me.name
}

output "instance_id" {
  description = "EC2 Spot instance id while the workspace is running"
  value       = length(aws_instance.workspace) > 0 ? aws_instance.workspace[0].id : null
}

output "tailscale_tag" {
  description = "Tailscale ACL tag attached to every cloud sandbox instance"
  value       = "tag:agent-sandbox"
}
