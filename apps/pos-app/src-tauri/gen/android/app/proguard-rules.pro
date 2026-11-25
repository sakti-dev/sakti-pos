# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
# Vendored tauri-api (dialog plugin) ships no consumer rules; without these
# R8 fails to complete while shrinking app.tauri.* classes.
-keep class app.tauri.** { *; }
-dontwarn app.tauri.**

# App-local plugin data classes cross the Rust<->Kotlin bridge by FIELD NAME
# (Gson reflection + serde deserialization). R8 renames those fields, which
# breaks every bridge payload (e.g. "missing field `address`" from
# listPrinters) — keep the whole plugin packages.
-keep class com.sakti_dev.umkmsmart.auth.** { *; }
-keep class com.sakti_dev.umkmsmart.cooktimer.** { *; }
-keep class com.sakti_dev.umkmsmart.photo.** { *; }
-keep class com.sakti_dev.umkmsmart.printer.** { *; }
-keep class com.sakti_dev.umkmsmart.qris.** { *; }
-keep class com.sakti_dev.umkmsmart.share.** { *; }
-keep class com.sakti_dev.umkmsmart.theme.** { *; }
