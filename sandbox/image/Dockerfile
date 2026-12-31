# syntax=docker/dockerfile:1.29
FROM node:26-bookworm-slim

ARG AGENT_UID=1000
ARG AGENT_GID=1000
ARG OPENCODE_VERSION=latest
ARG PLAYWRIGHT_VERSION=1.66.1
ARG INSTALL_CURSOR_CLI=false
ARG CURSOR_CLI_INSTALL_CMD=""
ARG SANDBOX_VERSION=0.1.0

LABEL org.opencontainers.image.title="org-sandbox" \
      org.opencontainers.image.description="Hardened non-root OCI coding agent sandbox for Podverse org repositories" \
      org.opencontainers.image.source="https://github.com/podverse/org-shared" \
      org.opencontainers.image.version="${SANDBOX_VERSION}" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

ENV DEBIAN_FRONTEND=noninteractive

# Core CLI toolchain (parity with CI / flake.nix) + Playwright Chromium runtime deps.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      gnupg \
      jq \
      libcap2-bin \
      make \
      openssl \
      postgresql-client \
      procps \
      python3 \
      python3-venv \
      ripgrep \
      sqlite3 \
      unzip \
      xz-utils \
      # Playwright Chromium runtime dependencies (Debian Bookworm)
      fonts-liberation \
      fonts-noto-color-emoji \
      libasound2 \
      libatk-bridge2.0-0 \
      libatk1.0-0 \
      libatspi2.0-0 \
      libcairo2 \
      libcups2 \
      libdbus-1-3 \
      libdrm2 \
      libgbm1 \
      libglib2.0-0 \
      libnspr4 \
      libnss3 \
      libpango-1.0-0 \
      libwayland-client0 \
      libx11-6 \
      libx11-xcb1 \
      libxcb1 \
      libxcomposite1 \
      libxdamage1 \
      libxext6 \
      libxfixes3 \
      libxkbcommon0 \
      libxrandr2 \
    && mkdir -p -m 755 /usr/share/keyrings \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
      -o /usr/share/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
      > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && rm -rf /var/lib/apt/lists/*

# Install OpenCode CLI (v2 @opencode/cli) globally (primary coding agent).
RUN npm install -g "@opencode/cli@${OPENCODE_VERSION}" \
    && npm cache clean --force \
    && opencode --version

# Install Playwright Chromium matched to the Podverse/MetaBoost lockfile.
# Keep browsers under /opt so writable cache tmpfs mounts never hide them.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN npm install -g "playwright@${PLAYWRIGHT_VERSION}" \
    && playwright install chromium \
    && chmod -R a+rX /opt/ms-playwright \
    && npm cache clean --force \
    && [ "$(playwright --version)" = "Version ${PLAYWRIGHT_VERSION}" ]

# Optional Cursor CLI install hook (opt-in via build args).
RUN if [ "${INSTALL_CURSOR_CLI}" = "true" ]; then \
      if [ -n "${CURSOR_CLI_INSTALL_CMD}" ]; then \
        bash -euo pipefail -c "${CURSOR_CLI_INSTALL_CMD}"; \
      else \
        echo "INSTALL_CURSOR_CLI=true set without CURSOR_CLI_INSTALL_CMD; skipping." >&2; \
      fi; \
    fi

# Configure non-root user 'agent' with configurable UID/GID to match host ownership.
RUN if id -u node >/dev/null 2>&1; then userdel -r node; fi \
    && if getent group "${AGENT_GID}" >/dev/null 2>&1; then \
         existing_group="$(getent group "${AGENT_GID}" | cut -d: -f1)"; \
         groupmod -n agent "${existing_group}"; \
       else \
         groupadd --gid "${AGENT_GID}" agent; \
       fi \
    && if getent passwd "${AGENT_UID}" >/dev/null 2>&1; then \
         existing_user="$(getent passwd "${AGENT_UID}" | cut -d: -f1)"; \
         usermod -l agent -g agent -d /home/agent -m -s /bin/bash "${existing_user}"; \
       else \
         useradd --uid "${AGENT_UID}" --gid "${AGENT_GID}" --create-home --home-dir /home/agent --shell /bin/bash agent; \
       fi \
    && mkdir -p \
      /workspace \
      /run/secrets \
      /home/agent/.agents \
      /home/agent/.cache \
      /home/agent/.config/opencode \
      /home/agent/.local/share/opencode \
      /home/agent/.npm \
    && chmod 0700 /run/secrets \
    && printf '%s\n' 'export PATH="/tmp/org-sandbox-bin:$PATH"' > /home/agent/.bash_profile \
    && cp /home/agent/.bash_profile /home/agent/.profile \
    && chown -R "${AGENT_UID}:${AGENT_GID}" /workspace /run/secrets /home/agent

COPY --chmod=0755 entrypoint.sh /usr/local/bin/sandbox-entrypoint.sh
COPY plugins /usr/local/share/org-sandbox/opencode/plugins
COPY core-AGENTS.md /usr/local/share/org-sandbox/opencode/AGENTS.md

ENV PATH=/tmp/org-sandbox-bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

ENV HOME=/home/agent \
    XDG_CACHE_HOME=/home/agent/.cache \
    XDG_CONFIG_HOME=/home/agent/.config \
    XDG_DATA_HOME=/home/agent/.local/share \
    npm_config_cache=/home/agent/.npm

USER agent
WORKDIR /workspace

ENTRYPOINT ["/usr/local/bin/sandbox-entrypoint.sh"]
CMD ["/bin/bash"]
