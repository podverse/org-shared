terraform {
  required_version = ">= 1.8.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    coder = {
      source  = "coder/coder"
      version = ">= 2.0.0, < 3.0.0"
    }
    tailscale = {
      source  = "tailscale/tailscale"
      version = ">= 0.17.0"
    }
  }
}
