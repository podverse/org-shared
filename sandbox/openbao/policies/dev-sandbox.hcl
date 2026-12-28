# Read-only dev-tier policy for org-sandbox host launchers.
#
# Install in OpenBao after interactive operator userpass login:
#   bao login -no-print -method=userpass username=operator
#   bao policy write dev-sandbox sandbox/openbao/policies/dev-sandbox.hcl
#
# Grant this policy only to the scoped dev-sandbox operator/role user. It permits
# reading safe dev-tier external keys under secret/data/dev/sandbox/* (for
# example a dev Podcast Index key stored at secret/dev/sandbox/podverse with
# keys PODCAST_INDEX_AUTH_KEY and PODCAST_INDEX_SECRET_KEY).
#
# It grants no access to alpha, beta, prod, production, v4, or other bot paths,
# and no access to secret/data/infra/github/alpha-deploy. The per-operator
# podverse-agent-<handle> App credentials are stored separately at
# secret/data/infra/github/agents/<handle> (#176/#177) and are read on the host
# to mint short-lived installation tokens; this policy intentionally does not
# grant access to that path.

path "secret/data/dev/sandbox/*" {
  capabilities = ["read"]
}
