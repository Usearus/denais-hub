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
        versionCode = 2
        versionName = "0.2"
        buildConfigField("String", "HOME_HUB_URL", "\"${property("homeHubUrl")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
