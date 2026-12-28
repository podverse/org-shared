# org-dev-env: one local Podverse + MetaBoost environment that shares one generated feed corpus.
# Run from the standalone org-shared checkout (pv/org-shared/dev-env), not from a product
# repo's org-shared submodule. Sibling checkouts default to ../../podverse and ../../metaboost
# (override with PODVERSE_DIR / METABOOST_DIR). Each sibling command runs through
# `direnv exec <repo>` so it gets that repo's own Nix environment (Podverse and MetaBoost pin
# different Node versions).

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
MANIFEST := $(CURDIR)/.data/corpus/manifest.json
BASE_URL := http://localhost:$(DEV_ENV_PORT)
IN_PODVERSE := direnv exec $(PODVERSE_PATH)
IN_METABOOST := direnv exec $(METABOOST_PATH)
SUBMAKE := env -u MAKEFLAGS -u MFLAGS -u MAKELEVEL make

.DEFAULT_GOAL := help

.PHONY: help
help:
	@echo 'org-dev-env (run from org-shared/dev-env)'
	@echo ''
	@echo 'Zero to running:'
	@echo '  make check        Sibling checkouts, direnv, Docker, and Node are present'
	@echo '  make up           link + env setup + infra + DB init in both repos'
	@echo '  make serve        Feed server + stand-in directory on :$(DEV_ENV_PORT) (leave running)'
	@echo '  make seed         corpus + MetaBoost buckets + Podverse parse + Podverse user content'
	@echo '                    (starts :$(DEV_ENV_PORT) for the seed when it is not already up)'
	@echo ''
	@echo 'Other:'
	@echo '  make corpus       Regenerate the feed corpus only (SIZE=tiny|small|large SEED=N)'
	@echo '  make seed-metaboost-bulk  Add MetaBoost faker users and buckets (new rows each run)'
	@echo '  make status       Server health and the dev-env override files'
	@echo '  make link         Point both repos at org-dev-env (writes dev-env.env overrides)'
	@echo '  make env          Rerun each repo'"'"'s local_env_link + local_env_setup (after make link)'
	@echo '  make unlink       Clear dev-env.env, then make env (back to the public directory)'
	@echo '  make down         Stop both repos'"'"' Docker infra (data kept)'
	@echo '  make wipe CONFIRM=1  Remove both repos'"'"' Docker volumes (local data deleted)'
	@echo '  make test         Unit tests for this directory'
	@echo ''
	@echo 'Product deps, builds, and app/dev processes run in each worktree'"'"'s org-sandbox container.'
	@echo 'Current: SIZE=$(SIZE) SEED=$(SEED) PODVERSE_DIR=$(PODVERSE_DIR) METABOOST_DIR=$(METABOOST_DIR)'

.PHONY: check
check:
	@test -d $(PODVERSE_PATH) || (echo "Missing $(PODVERSE_DIR). Clone podverse beside org-shared." && exit 1)
	@test -d $(METABOOST_PATH) || (echo "Missing $(METABOOST_DIR). Clone metaboost beside org-shared." && exit 1)
	@command -v direnv >/dev/null || (echo "direnv is required." && exit 1)
	@command -v node >/dev/null || (echo "node is required (run direnv allow in the org-shared checkout)." && exit 1)
	@docker info >/dev/null 2>&1 || (echo "Docker is not running." && exit 1)
	@$(IN_PODVERSE) node --version >/dev/null || (echo "Run: direnv allow $(PODVERSE_DIR)" && exit 1)
	@$(IN_METABOOST) node --version >/dev/null || (echo "Run: direnv allow $(METABOOST_DIR)" && exit 1)
	@echo "OK: podverse node $$($(IN_PODVERSE) node --version 2>/dev/null), metaboost node $$($(IN_METABOOST) node --version 2>/dev/null), org-dev-env node $$(node --version)"

.PHONY: install
install: check
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run deps:init
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run build:packages
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run build -w apps/workers
	cd $(METABOOST_PATH) && $(IN_METABOOST) npm run deps:init
	cd $(METABOOST_PATH) && $(IN_METABOOST) npm run build:packages
	cd $(METABOOST_PATH) && $(IN_METABOOST) npm run build -w @metaboost/generate-data

.PHONY: link
link:
	node src/env/overrides.mjs link

.PHONY: unlink
unlink:
	node src/env/overrides.mjs unlink
	$(MAKE) env

# Re-apply home overrides (including dev-env.env) to both repos' generated env files.
.PHONY: env
env:
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) $(SUBMAKE) local_env_link local_env_setup
	cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_env_link local_env_setup
	@echo 'Refresh each worktree'"'"'s org-sandbox env, then restart Podverse dev:all:watch and MetaBoost dev:all inside the container.'

.PHONY: up
up: check link
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) $(SUBMAKE) local_env_prepare local_env_link local_setup
	cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_env_prepare local_env_link local_setup
	@echo ''
	@echo 'Infra is up. Run: make seed'
	@echo 'Then leave these running, one terminal each. make serve is what the apps and playback fetch:'
	@echo '  org-dev-env:  make serve'
	@echo '  podverse:    ../sandbox/bin/org-sandbox exec --worktree <podverse-worktree> -- npm run dev:all:watch'
	@echo '  metaboost:   ../sandbox/bin/org-sandbox exec --worktree <metaboost-worktree> -- npm run dev:all'

.PHONY: corpus
corpus:
	node src/corpus/generate.mjs --size $(SIZE) --seed $(SEED)

.PHONY: serve
serve:
	@test -f $(MANIFEST) || node src/corpus/generate.mjs --size $(SIZE) --seed $(SEED)
	node src/server/serve.mjs

.PHONY: seed
seed: corpus
	node src/server/with-server.mjs -- $(MAKE) seed-steps

# The steps assume the server is already up. `seed` and the public targets start it.
.PHONY: seed-steps
seed-steps: seed-metaboost-steps seed-podverse-steps
	@echo 'Seed complete. Podverse and MetaBoost share $(MANIFEST).'

.PHONY: seed-metaboost
seed-metaboost:
	node src/server/with-server.mjs -- $(MAKE) seed-metaboost-steps

.PHONY: seed-metaboost-steps
seed-metaboost-steps:
	cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_generate_data ARGS='main --manifest $(MANIFEST) --manifestOnly --namespace org-dev-env'

# Optional: MetaBoost's faker data (users, bucket trees, admins, invitations) on top of the corpus.
# Each run adds a new namespace of rows.
.PHONY: seed-metaboost-bulk
seed-metaboost-bulk:
	cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_generate_data ARGS='both --rows 10 --profile small --seed $(SEED)'

.PHONY: seed-podverse
seed-podverse:
	node src/server/with-server.mjs -- $(MAKE) seed-podverse-steps

.PHONY: seed-podverse-steps
seed-podverse-steps:
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run workers:parse_trending_feeds -- -max $(PODVERSE_PARSE_MAX)
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run workers:parse_music_medium_feeds -- -max $(PODVERSE_PARSE_MAX)
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run directory_filter_reconcile -w apps/workers
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run workers:seed_local_user_content
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run workers:seed_simulated_stats
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) npm run stats_recommendations_refresh -w apps/workers -- -full

.PHONY: status
status:
	@echo "== org-dev-env server ($(BASE_URL))"
	@curl -fsS $(BASE_URL)/health || echo 'not running (make serve)'
	@echo ''
	@node src/env/overrides.mjs show

.PHONY: down
down:
	-cd $(PODVERSE_PATH) && $(IN_PODVERSE) $(SUBMAKE) local_all_down
	-cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_down

.PHONY: wipe
wipe:
	@test "$(CONFIRM)" = "1" || (echo "wipe deletes local Podverse and MetaBoost Docker volumes. Rerun with CONFIRM=1." && exit 1)
	cd $(PODVERSE_PATH) && $(IN_PODVERSE) $(SUBMAKE) local_clean
	cd $(METABOOST_PATH) && $(IN_METABOOST) $(SUBMAKE) local_clean
	rm -rf .data

.PHONY: test
test:
	node --test
