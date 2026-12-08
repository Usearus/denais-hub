plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.homehub.launcher"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.homehub.launcher"
        minSdk = 26
        targetSdk = 35
        versionCode = property("launcherVersion").toString().toInt()
        versionName = "0.${property("launcherVersion")}"
        manifestPlaceholders["allowHttp"] = property("allowHttp").toString()
        buildConfigField("String", "HOME_HUB_URL", "\"${property("homeHubUrl")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
