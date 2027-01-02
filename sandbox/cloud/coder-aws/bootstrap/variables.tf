variable "aws_region" {
  description = "AWS region for the account-level budget guardrail."
  type        = string
  default     = "us-east-1"
}

variable "budget_name" {
  description = "Account-wide AWS monthly budget name (covers all AWS spend, not only cloud burst)."
  type        = string
  default     = "podverse-org-monthly-guardrail"
}

variable "monthly_budget_usd" {
  description = "Monthly account-wide AWS Budget limit in USD for the Podverse org guardrail (all AWS spend, not only cloud burst)."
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
