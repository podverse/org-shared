# syntax=docker/dockerfile:1.29
FROM alpine:3.21

LABEL org.opencontainers.image.title="org-sandbox-ingress-proxy" \
      org.opencontainers.image.description="Minimal hardened localhost-only TCP ingress relay for org-sandbox OpenCode GUI sessions" \
      org.opencontainers.image.source="https://github.com/podverse/org-shared" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

RUN apk add --no-cache socat \
    && addgroup -S ingress \
    && adduser -S -D -H -G ingress ingress

COPY --chmod=0755 entrypoint.sh /usr/local/bin/ingress-proxy-entrypoint.sh

USER ingress

ENTRYPOINT ["/usr/local/bin/ingress-proxy-entrypoint.sh"]
