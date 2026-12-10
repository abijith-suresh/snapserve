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

# Media directory: the media_data volume is mounted here and inherits this ownership.
RUN addgroup -S snapserve \
    && adduser -S snapserve -G snapserve \
    && mkdir -p /var/lib/snapserve/media \
    && chown snapserve:snapserve /var/lib/snapserve/media

WORKDIR /app

COPY --from=builder /workspace/backend/snapserve-api/build/libs/*.jar app.jar

USER snapserve

EXPOSE 8080

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
