import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    base
    alias(libs.plugins.kotlin.jvm)
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_25
    }
}

tasks.withType<JavaCompile> {
    options.release = 25
}

configurations {
    register("geoserver"){
        isTransitive = false
    }

    register("logging") {
        isTransitive = false
    }
}

dependencies {
    "geoserver"(libs.gt.jdbc)
    "geoserver"(libs.ojdbc17)
    "geoserver"(libs.matrikkel.geotools.jdbc)

    "logging"(libs.log4j.layout)
    // Kotlin-stdlib følger ikke med GeoServer-imaget.
    "logging"(libs.kotlin.stdlib)

    // RequestIdFilter: alt dette følger med GeoServer-imaget ved kjøring.
    compileOnly(libs.gs.main) { isTransitive = false }
    compileOnly(libs.jakarta.servlet.api)
    compileOnly(libs.log4j.api)

    testImplementation(libs.gs.main) { isTransitive = false }
    testImplementation(libs.jakarta.servlet.api)
    testImplementation(libs.log4j.api)
    testImplementation(libs.log4j.core)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.test {
    useJUnitPlatform()
}

// Datamappen og tomcat-konfig kopieres inn i imaget separat, og skal ikke ligge i jar-filen.
tasks.jar {
    archiveBaseName = "matrikkel-geoserver-request-id"
    exclude("data/**", "tomcat/**")
}

tasks.register<Copy>("copyGeoserverLibs") {
    from(configurations["geoserver"])
    into(layout.buildDirectory.dir("geoserver"))
}
tasks.register<Sync>("copyLoggingLibs") {
    from(configurations["logging"])
    from(tasks.jar)
    into(layout.buildDirectory.dir("logging"))
}

tasks.named("check") {
    dependsOn("copyGeoserverLibs")
    dependsOn("copyLoggingLibs")
}
