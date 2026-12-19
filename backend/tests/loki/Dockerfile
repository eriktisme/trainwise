# Loki's image has no shell or HTTP client, so a static busybox gives Compose's healthcheck one.
FROM busybox:1.38.0-musl AS busybox
FROM grafana/loki:3.7.11
COPY --from=busybox /bin/busybox /bin/busybox
