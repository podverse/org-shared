output "budget_name" {
  description = "Account-wide AWS Budget name for Podverse org monthly guardrail alerts"
  value       = aws_budgets_budget.monthly_cloud_burst.name
}

output "budget_action_arn" {
  description = "AWS Budgets hard-stop action ARN that denies new provisioner RunInstances at the forecast threshold"
  value       = aws_budgets_budget_action.cloud_burst_hard_stop.arn
}

output "budget_deny_policy_arn" {
  description = "IAM deny policy attached by the budget action to the Coder provisioner user"
  value       = aws_iam_policy.cloud_burst_budget_deny.arn
}
