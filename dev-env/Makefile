# org-dev-env: one containerized local Podverse + MetaBoost environment sharing one generated
# feed corpus. Run from the standalone org-shared checkout (pv/org-shared/dev-env), not from a
# product repo's org-shared submodule. Sibling checkouts default to ../../podverse and
# ../../metaboost (override with PODVERSE_DIR / METABOOST_DIR). Product repo dependencies,
# builds, env setup, seeds, and dev servers run inside their org-sandbox containers; no host
# repo Node/direnv app execution or host npm installs.

SHELL := /bin/bash

PODVERSE_DIR ?= ../../podverse
METABOOST_DIR ?= ../../metaboost
# A Nix dev shell exports SIZE as the binutils size(1) command. A corpus size is
# tiny, small, or large. Any other value, including that export, means small.
ifeq ($(filter tiny small large,$(SIZE)),)
SIZE := small
endif
SEED ?= 42
DEV_ENV_PORT ?= 4300
PODVERSE_PARSE_MAX ?= 1000

export DEV_ENV_PORT

PODVERSE_PATH := $(abspath $(PODVERSE_DIR))
METABOOST_PATH := $(abspath $(METABOOST_DIR))
ORG_SHARED_ROOT := $(abspath $(CURDIR)/..)
ORG_SANDBOX ?= $(ORG_SHARED_ROOT)/sandbox/bin/org-sandbox
CONTAINER_CLI := node src/container/cli.mjs
MANIFEST := $(CURDIR)/.data/corpus/manifest.json
BASE_URL := http://localhost:$(DEV_ENV_PORT)
SUBMAKE := env -u MAKEFLAGS -u MFLAGS -u MAKELEVEL make

.DEFAULT_GOAL := help

.PHONY: help
help:
	@echo 'org-dev-env (run from org-shared/dev-env)'
	@echo ''
	@echo 'Zero to running (all app/deps commands run in org-sandbox containers):'
	@echo '  make check        Docker, org-sandbox, and target worktrees are present'
	@echo '  make install      Provision/build Linux deps in both repo containers (first run only)'
	@echo '  make up           link + env setup + infra + DB init in both repos'
	@echo '  make serve        Containerized feed server + stand-in directory on :$(DEV_ENV_PORT)'
	@echo '  make seed         corpus + MetaBoost buckets + Podverse parse + Podverse user content'
	@echo '                    (starts a temporary containerized :$(DEV_ENV_PORT) server if needed)'
	@echo ''
	@echo 'Other:'
	@echo '  make corpus       Regenerate the feed corpus only (SIZE=tiny|small|large SEED=N)'
	@echo '  make seed-metaboost-bulk  Add MetaBoost faker users and buckets (new rows each run)'
	@echo '  make status       Containerized server health, org-sandbox status, override files'
	@echo '  make link         Point both repos at org-dev-env (writes dev-env.env overrides)'
	@echo '  make env          Refresh dev-env.env into worktree containers and rerun repo env setup'
	@echo '  make unlink       Clear dev-env.env, then make env (back to the public directory)'
	@echo '  make down         Stop dev stacks, server container, and both repos Docker infra'
	@echo '  make wipe CONFIRM=1  Remove both repos Docker volumes and corpus (local data deleted)'
	@echo '  make test         Unit tests for this directory'
	@echo ''
	@echo 'After make up + make serve, start repo dev stacks in their containers:'
	@echo "  $(ORG_SANDBOX) dev up --repo podverse --worktree $(PODVERSE_PATH) --detach"
	@echo "  $(ORG_SANDBOX) dev up --repo metaboost --worktree $(METABOOST_PATH) --detach"
	@echo '  $(ORG_SANDBOX) dev ports --worktree <path>   # host-browser loopback slot URLs'
	@echo ''
	@echo 'Current: SIZE=$(SIZE) SEED=$(SEED) PODVERSE_DIR=$(PODVERSE_DIR) METABOOST_DIR=$(METABOOST_DIR) DEV_ENV_PORT=$(DEV_ENV_PORT)'

.PHONY: check
check:
	@test -d $(PODVERSE_PATH) || (echo "Missing $(PODVERSE_DIR). Clone podverse beside org-shared." && exit 1)
	@test -d $(METABOOST_PATH) || (echo "Missing $(METABOOST_DIR). Clone metaboost beside org-shared." && exit 1)
	@test -f $(PODVERSE_PATH)/package.json || (echo "Missing Podverse package.json in $(PODVERSE_PATH)." && exit 1)
	@test -f $(METABOOST_PATH)/package.json || (echo "Missing MetaBoost package.json in $(METABOOST_PATH)." && exit 1)
	@command -v docker >/dev/null || (echo "Docker is required." && exit 1)
	@docker info >/dev/null 2>&1 || (echo "Docker is not running." && exit 1)
	@command -v node >/dev/null || (echo "node is required (run direnv allow in org-shared)." && exit 1)
	@test -x "$(ORG_SANDBOX)" || (echo "Missing org-sandbox launcher: $(ORG_SANDBOX). Run from the standalone org-shared checkout." && exit 1)
	@git -C $(PODVERSE_PATH) rev-parse --is-inside-work-tree >/dev/null 2>&1 || (echo "$(PODVERSE_PATH) is not a git worktree." && exit 1)
	@git -C $(METABOOST_PATH) rev-parse --is-inside-work-tree >/dev/null 2>&1 || (echo "$(METABOOST_PATH) is not a git worktree." && exit 1)
	@echo "OK: docker, org-sandbox, and both target worktrees are ready (no host repo direnv/Node app setup required)"

.PHONY: install
install: check
	@$(ORG_SANDBOX) deps --repo podverse --worktree $(PODVERSE_PATH)
	@$(ORG_SANDBOX) exec --worktree $(PODVERSE_PATH) -- sh -lc 'cd /workspace && npm run build:packages && npm run build -w apps/workers'
	@$(ORG_SANDBOX) deps --repo metaboost --worktree $(METABOOST_PATH)
	@$(ORG_SANDBOX) exec --worktree $(METABOOST_PATH) -- sh -lc 'cd /workspace && npm run build:packages && npm run build -w @metaboost/generate-data'

.PHONY: link
link:
	@test -x "$(ORG_SANDBOX)" || (echo "Missing org-sandbox launcher: $(ORG_SANDBOX)." && exit 1)
	node src/env/overrides.mjs link
	@$(ORG_SANDBOX) refresh-env --repo podverse --worktree $(PODVERSE_PATH)
	@$(ORG_SANDBOX) refresh-env --repo metaboost --worktree $(METABOOST_PATH)
	@echo 'Linked dev-env.env and materialized host overrides into both worktrees.'

.PHONY: unlink
unlink:
	node src/env/overrides.mjs unlink
	$(MAKE) env

# Materialize dev-env.env into both worktrees and regenerate repo env files inside their containers.
.PHONY: env
env:
	@test -x "$(ORG_SANDBOX)" || (echo "Missing org-sandbox launcher: $(ORG_SANDBOX)." && exit 1)
	@$(ORG_SANDBOX) refresh-env --repo podverse --worktree $(PODVERSE_PATH)
	@$(ORG_SANDBOX) refresh-env --repo metaboost --worktree $(METABOOST_PATH)
	@$(ORG_SANDBOX) exec --worktree $(PODVERSE_PATH) -- sh -lc 'cd /workspace && make local_env_setup'
	@$(ORG_SANDBOX) exec --worktree $(METABOOST_PATH) -- sh -lc 'cd /workspace && make local_env_setup'
	@echo 'Materialized dev-env.env and regenerated repo env inside both org-sandbox containers.'
	@echo 'Restart repo dev stacks (`org-sandbox dev down` then `org-sandbox dev up`) to read the new env.'

.PHONY: up
up: check link
	@$(MAKE) env
	@$(SUBMAKE) -C $(PODVERSE_PATH) local_infra_up
	@$(SUBMAKE) -C $(METABOOST_PATH) local_infra_up
	@$(SUBMAKE) -C $(PODVERSE_PATH) local_db_init
	@$(SUBMAKE) -C $(METABOOST_PATH) local_db_init
	@echo ''
	@echo 'Infra is up and databases are initialized. Run: make seed'
	@echo 'Then leave the shared server running: make serve'
	@echo 'Start repo dev stacks inside their org-sandbox containers:'
	@echo "  $(ORG_SANDBOX) dev up --repo podverse --worktree $(PODVERSE_PATH) --detach"
	@echo "  $(ORG_SANDBOX) dev up --repo metaboost --worktree $(METABOOST_PATH) --detach"
	@echo 'Inspect host-browser URLs with: $(ORG_SANDBOX) dev ports --worktree <path>'

.PHONY: corpus
corpus:
	@$(CONTAINER_CLI) corpus --size $(SIZE) --seed $(SEED)

.PHONY: serve
serve:
	@test -f $(MANIFEST) || $(MAKE) corpus
	@$(CONTAINER_CLI) serve

.PHONY: seed
seed: corpus
	node src/server/with-server.mjs -- $(MAKE) seed-steps

# The steps assume the containerized server is already up. `seed` and the public targets start it.
.PHONY: seed-steps
seed-steps: seed-metaboost-steps seed-podverse-steps
	@echo 'Seed complete. Podverse and MetaBoost share $(MANIFEST).'

.PHONY: seed-metaboost
seed-metaboost:
	node src/server/with-server.mjs -- $(MAKE) seed-metaboost-steps

.PHONY: seed-metaboost-steps
seed-metaboost-steps:
	@$(ORG_SANDBOX) exec --worktree $(METABOOST_PATH) -- sh -lc 'cd /workspace && curl -fsS "http://localhost:$(DEV_ENV_PORT)/manifest.json" -o /tmp/org-dev-env-manifest.json && make local_generate_data ARGS="main --manifest /tmp/org-dev-env-manifest.json --manifestOnly --namespace org-dev-env"'

# Optional: MetaBoost's faker data (users, bucket trees, admins, invitations) on top of the corpus.
# Each run adds a new namespace of rows.
.PHONY: seed-metaboost-bulk
seed-metaboost-bulk:
	@$(ORG_SANDBOX) exec --worktree $(METABOOST_PATH) -- sh -lc 'cd /workspace && make local_generate_data ARGS="both --rows 10 --profile small --seed $(SEED)"'

.PHONY: seed-podverse
seed-podverse:
	node src/server/with-server.mjs -- $(MAKE) seed-podverse-steps

.PHONY: seed-podverse-steps
seed-podverse-steps:
	@$(ORG_SANDBOX) exec --worktree $(PODVERSE_PATH) -- sh -lc 'cd /workspace && npm run workers:parse_trending_feeds -- -max $(PODVERSE_PARSE_MAX) && npm run workers:parse_music_medium_feeds -- -max $(PODVERSE_PARSE_MAX) && npm run directory_filter_reconcile -w apps/workers && npm run workers:seed_local_user_content && npm run workers:seed_simulated_stats && npm run stats_recommendations_refresh -w apps/workers -- -full'

.PHONY: status
status:
	@$(CONTAINER_CLI) status
	@echo ''
	@$(ORG_SANDBOX) status || true
	@echo ''
	@node src/env/overrides.mjs show

.PHONY: down
down:
	-@$(CONTAINER_CLI) down
	-@$(ORG_SANDBOX) dev down --worktree $(PODVERSE_PATH)
	-@$(ORG_SANDBOX) dev down --worktree $(METABOOST_PATH)
	-@$(SUBMAKE) -C $(PODVERSE_PATH) local_all_down
	-@$(SUBMAKE) -C $(METABOOST_PATH) local_down

.PHONY: wipe
wipe:
	@test "$(CONFIRM)" = "1" || (echo "wipe deletes local Podverse and MetaBoost Docker volumes. Rerun with CONFIRM=1." && exit 1)
	-@$(CONTAINER_CLI) down
	-@$(ORG_SANDBOX) dev down --worktree $(PODVERSE_PATH)
	-@$(ORG_SANDBOX) dev down --worktree $(METABOOST_PATH)
	@$(SUBMAKE) -C $(PODVERSE_PATH) local_clean
	@$(SUBMAKE) -C $(METABOOST_PATH) local_clean
	@rm -rf .data

.PHONY: test
test:
	node --test
