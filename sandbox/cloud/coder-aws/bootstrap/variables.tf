variable "aws_region" {
  description = "AWS region for the account-level budget guardrail."
  type        = string
  default     = "us-east-1"
}

variable "monthly_budget_usd" {
  description = "Monthly AWS Budget limit in USD for cloud sandbox guardrails."
  type        = number
  default     = 100
}

variable "budget_alert_email" {
  description = "Email address for AWS Budgets notifications at 25%, 50%, and 100%."
  type        = string
}

variable "create_spot_service_linked_role" {
  description = "Create the EC2 Spot service-linked role if the account does not have it yet."
  type        = bool
  default     = false
}

variable "provisioner_user_name" {
  description = "IAM user that the budget hard-stop IAM policy is attached to when the forecasted budget threshold is reached."
  type        = string
  default     = "podverse-coder-provisioner"
}
