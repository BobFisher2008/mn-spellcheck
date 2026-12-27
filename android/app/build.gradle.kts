// Kids' spelling game for Android: one WebView over the game page, bundled as assets.
// The page is built by `npm run build:android` (build/build-android.mjs) into ../../dist/android-assets.
import java.util.Properties

plugins {
    id("com.android.application")
}

val gameAssets = rootProject.file("../dist/android-assets")
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "mn.spellcheck.kids"
    compileSdk = 36

    defaultConfig {
        applicationId = "mn.spellcheck.kids"
        minSdk = 24
        targetSdk = 36
        versionCode = 4
        versionName = "2.0.1"
    }

    signingConfigs {
        if (keystoreProps.isNotEmpty()) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".test" // installs beside the released app; its name is in src/debug/res
        }
        release {
            isMinifyEnabled = false
            if (keystoreProps.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }

    sourceSets["main"].assets.directories.add(gameAssets.path)

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.named("preBuild") {
    doFirst {
        if (!gameAssets.resolve("games/index.html").exists())
            throw GradleException("Game page not built: run `npm run build:android` from the repository root.")
    }
}
