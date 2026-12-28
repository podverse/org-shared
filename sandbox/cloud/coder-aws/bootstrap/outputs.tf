output "budget_name" {
  description = "AWS Budget name for cloud burst cost alerts"
  value       = aws_budgets_budget.monthly_cloud_burst.name
}
