FROM docker.io/library/eclipse-temurin:25-jdk-alpine AS builder

WORKDIR /workspace

COPY gradle gradle
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY backend/snapserve-api/build.gradle.kts backend/snapserve-api/build.gradle.kts

# Dependencies first (no sources yet): this layer is reused until a build script changes.
RUN chmod +x gradlew \
    && ./gradlew :backend:snapserve-api:dependencies --no-daemon --quiet > /dev/null

COPY backend/snapserve-api/src backend/snapserve-api/src
RUN ./gradlew :backend:snapserve-api:bootJar --no-daemon

FROM docker.io/library/eclipse-temurin:25-jre-alpine

ENV MEDIA_STORAGE_PATH=/var/lib/snapserve/media

# busybox wget (already in the image) serves the Compose health check.
RUN addgroup -S snapserve \
    && adduser -S snapserve -G snapserve \
    && mkdir -p "$MEDIA_STORAGE_PATH" \
    && chown snapserve:snapserve "$MEDIA_STORAGE_PATH"

WORKDIR /app

COPY --from=builder /workspace/backend/snapserve-api/build/libs/*.jar app.jar

USER snapserve

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=12 \
    CMD wget --quiet --spider http://127.0.0.1:8080/actuator/health/readiness || exit 1

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
