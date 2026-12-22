plugins {
    alias(libs.plugins.spring.boot)
    alias(libs.plugins.spring.dep.mgmt)
    alias(libs.plugins.spotless)
}

dependencies {
    implementation(libs.spring.boot.starter.web)
    implementation(libs.spring.boot.starter.security)
    implementation(libs.spring.boot.starter.data.jpa)
    implementation(libs.spring.boot.starter.oauth2.resource.server)
    implementation(libs.spring.boot.starter.actuator)
    implementation(libs.spring.boot.starter.validation)
    implementation(libs.springdoc.openapi)
    implementation(libs.spring.boot.starter.flyway)
    implementation(libs.spring.boot.starter.mail)
    // ImageIO has no WebP reader of its own; uploads are decoded and re-encoded, so this is needed.
    implementation(libs.twelvemonkeys.webp)

    runtimeOnly(libs.flyway.database.postgresql)
    runtimeOnly(libs.postgresql)

    // Compile-time access to PSQLException so schema tests can assert the violated constraint.
    testImplementation(libs.postgresql)
    testImplementation(libs.spring.boot.starter.test)
    testImplementation(libs.spring.security.test)
    testImplementation(libs.spring.boot.starter.webmvc.test)
    testImplementation(libs.spring.boot.testcontainers)
    testImplementation(libs.testcontainers.junit.jupiter)
    testImplementation(libs.testcontainers.postgresql)
    // An in-process SMTP server that captures what the app sends.
    testImplementation(libs.greenmail)
}

// The committed OpenAPI snapshot the frontend client is generated from. OpenApiSpecExportTest
// rewrites it on every test run; CI fails when the committed copy differs.
val openApiSnapshot = rootProject.layout.projectDirectory.file("frontend/src/shared/api/generated/openapi.json")

tasks.test {
    systemProperty("snapserve.openapi.output", openApiSnapshot.asFile.absolutePath)
    outputs.file(openApiSnapshot)
    // One test JVM with a fixed heap: integration tests share one Postgres container per JVM
    // (PostgresTestConfig) and at most four cached Spring contexts (src/test/resources/spring.properties).
    maxHeapSize = "512m"
    maxParallelForks = 1
}

tasks.bootRun {
    // A fixed default instead of a quarter of the machine's RAM. Two worst-case photo decodes at
    // once (a 16 MP WebP holds ~300 MB while it decodes) need about 800 MB.
    jvmArgs("-Xmx1g")
}

tasks.jar {
    // Only the executable boot jar is shipped; the plain jar would break the Dockerfile's *.jar copy.
    enabled = false
}

spotless {
    java {
        googleJavaFormat()
        removeUnusedImports()
        trimTrailingWhitespace()
        endWithNewline()
    }
}
