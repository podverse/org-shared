# syntax=docker/dockerfile:1.29
FROM alpine:3.21

LABEL org.opencontainers.image.title="org-sandbox-egress-proxy" \
      org.opencontainers.image.description="Lightweight allowlist-only HTTP/HTTPS egress proxy for org-sandbox" \
      org.opencontainers.image.source="https://github.com/podverse/org-shared" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

RUN apk add --no-cache bash squid \
    && mkdir -p /etc/egress-proxy /run/egress-proxy

COPY --chmod=0644 allowlist.base.txt /etc/egress-proxy/allowlist.base.txt
COPY --chmod=0644 squid.conf.template /etc/egress-proxy/squid.conf.template
COPY --chmod=0755 validate-domain.sh /usr/local/bin/validate-domain.sh
COPY --chmod=0755 entrypoint.sh /usr/local/bin/egress-proxy-entrypoint.sh

USER squid
EXPOSE 3128

ENTRYPOINT ["/usr/local/bin/egress-proxy-entrypoint.sh"]
