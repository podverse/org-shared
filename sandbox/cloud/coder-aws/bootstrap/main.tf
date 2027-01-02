provider "aws" {
  region = var.aws_region
}

# Account-wide monthly guardrail: intentionally unfiltered so it covers all
# Podverse AWS spend, not only cloud-burst workspaces.
resource "aws_budgets_budget" "monthly_cloud_burst" {
  name         = var.budget_name
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = ["25", "50", "100"]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.budget_alert_email]
    }
  }
}

# Hard spending guardrail: when the forecasted account-wide monthly spend
# reaches the budget limit, attach an explicit Deny for new EC2 instances to
# the Coder provisioner user. Existing workspaces can still be stopped/destroyed.
resource "aws_iam_policy" "cloud_burst_budget_deny" {
  name        = "PodverseCloudBurstBudgetDeny"
  description = "Deny new cloud-burst EC2 instances when the monthly budget threshold is reached"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "DenyNewCloudBurstInstancesAtBudget"
        Effect   = "Deny"
        Action   = ["ec2:RunInstances"]
        Resource = "*"
      }
    ]
  })
}

data "aws_iam_policy_document" "budget_action_assume" {
  statement {
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["budgets.amazonaws.com"]
    }

    actions = ["sts:AssumeRole"]
  }
}

resource "aws_iam_role" "budget_action" {
  name               = "PodverseBudgetsActionExecution"
  description        = "Execution role for the Podverse org-wide monthly AWS Budget action"
  assume_role_policy = data.aws_iam_policy_document.budget_action_assume.json
}

data "aws_iam_policy_document" "budget_action_permissions" {
  statement {
    effect = "Allow"
    actions = [
      "iam:AttachUserPolicy",
      "iam:DetachUserPolicy",
      "iam:GetPolicy",
      "iam:GetPolicyVersion",
      "iam:GetUser",
      "iam:ListAttachedUserPolicies",
      "iam:ListEntitiesForPolicy",
      "iam:ListPolicies",
      "iam:ListPolicyVersions",
      "iam:ListUsers",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "budget_action" {
  name   = "PodverseBudgetsActionExecution"
  role   = aws_iam_role.budget_action.id
  policy = data.aws_iam_policy_document.budget_action_permissions.json
}

resource "aws_budgets_budget_action" "cloud_burst_hard_stop" {
  budget_name        = aws_budgets_budget.monthly_cloud_burst.name
  action_type        = "APPLY_IAM_POLICY"
  approval_model     = "AUTOMATIC"
  notification_type  = "FORECASTED"
  execution_role_arn = aws_iam_role.budget_action.arn

  action_threshold {
    action_threshold_type  = "PERCENTAGE"
    action_threshold_value = 100
  }

  definition {
    iam_action_definition {
      policy_arn = aws_iam_policy.cloud_burst_budget_deny.arn
      users      = [var.provisioner_user_name]
    }
  }

  subscriber {
    address           = var.budget_alert_email
    subscription_type = "EMAIL"
  }
}

resource "aws_iam_service_linked_role" "spot" {
  count            = var.create_spot_service_linked_role ? 1 : 0
  aws_service_name = "spot.amazonaws.com"
}
