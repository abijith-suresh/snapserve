plugins {
    alias(libs.plugins.spotless) apply false
}

subprojects {
    // :backend is a virtual parent directory project with no source — skip it
    if (childProjects.isEmpty()) {
        apply(plugin = "java")

        extensions.configure<JavaPluginExtension> {
            toolchain { languageVersion.set(JavaLanguageVersion.of(25)) }
        }

        repositories {
            mavenCentral()
        }

        tasks.withType<Test> {
            useJUnitPlatform()
        }
    }
}
