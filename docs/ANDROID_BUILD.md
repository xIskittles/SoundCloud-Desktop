# Сборка Android APK (SoundCloud Desktop → Android)

Руководство по подготовке окружения и сборке устанавливаемого `.apk` для Android (Tauri v2).

---

## 1. Системные требования / Prerequisites

1. **Node.js >= 22** + **pnpm** (`corepack enable`).
2. **Rust toolchain** (`rustup`) + цели Android:
   ```bash
   rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
   ```
   *(Для установки на современный физический телефон достаточно `aarch64-linux-android`.)*
3. **JDK 17** (`JAVA_HOME` указывает на корень JDK 17).
4. **Android SDK & NDK** (через Android Studio или `sdkmanager`):
   - Android SDK Platform **API 35** (`platforms;android-35`)
   - Android SDK Build-Tools **35.0.0** (`build-tools;35.0.0`)
   - Android NDK (**r26d** / `26.3.11579264` или **r27** / `27.x`)
   - Переменные окружения:
     - **Windows (PowerShell)**:
       ```powershell
       $env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17"
       $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
       $env:NDK_HOME = "$env:ANDROID_HOME\ndk\27.0.12077973"
       $env:ANDROID_NDK_HOME = $env:NDK_HOME
       ```
     - **Linux / macOS**:
       ```bash
       export JAVA_HOME=/usr/lib/jvm/java-17-openjdk
       export ANDROID_HOME="$HOME/Android/Sdk"
       export NDK_HOME="$ANDROID_HOME/ndk/27.0.12077973"
       export ANDROID_NDK_HOME="$NDK_HOME"
       ```

---

## 2. Инициализация и проверка проекта / Project Setup

В корне `desktop/`:

```bash
cd desktop
corepack pnpm install
```

Проект `desktop/src-tauri/gen/android/` и конфигурация `desktop/src-tauri/tauri.android.conf.json` + `desktop/src-tauri/capabilities/mobile.json` уже подготовлены, однако файлы Gradle Wrapper (`gradlew`, `gradlew.bat`, `gradle/wrapper/`) в `desktop/src-tauri/gen/android/` не хранятся в репозитории и генерируются локально при инициализации.

Если `gradlew` / `gradlew.bat` / `gradle/wrapper/` ещё отсутствуют в `desktop/src-tauri/gen/android/` (или нужно перегенерировать плагин-привязки Gradle под локальный NDK/SDK), обязательно выполните перед первой сборкой:

```bash
cd desktop
corepack pnpm android:init
```

После этого можно запускать `corepack pnpm android:dev` или `corepack pnpm android:build`.

---

## 3. Разработка на устройстве / эмуляторе (`android:dev`)

```bash
cd desktop
corepack pnpm android:dev
```

---

## 4. Сборка устанавливаемого APK (`android:build`)

### Релизный универсальный APK (ARM64 + ARMv7 + x86_64):
```bash
cd desktop
corepack pnpm android:build
```

### Быстрая сборка только под ARM64 (современные Android-смартфоны):
```bash
cd desktop
corepack pnpm tauri android build --apk --target aarch64 --config src-tauri/tauri.android.conf.json
```

### Подпись Release APK (для установки поверх без debug-флага):
```bash
keytool -genkey -v -keystore release.keystore -alias sc-android -keyalg RSA -keysize 2048 -validity 10000
```
После сборки неподписанного релизного APK (`desktop/src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk`):
```bash
"$ANDROID_HOME/build-tools/35.0.0/zipalign" -v -p 4 app-universal-release-unsigned.apk app-aligned.apk
"$ANDROID_HOME/build-tools/35.0.0/apksigner" sign --ks release.keystore --out SoundCloud-Android.apk app-aligned.apk
```

### Установка на телефон по ADB:
```bash
adb install -r SoundCloud-Android.apk
```

---

## 5. Изоляция десктопных модулей

Модули, специфичные для десктопа (`tray`, `popover`, `hotkeys`, `discord`, `obs`, `pay_card`, `chat`, `voice`, `local_library`, `upload`, `track_cache`, `video_cache`, `rodio`/`cpal`/`souvlaki`, локальный `warp` proxy/static сервер), изолированы через `#[cfg(not(target_os = "android"))]` в `desktop/src-tauri/` и `isAndroid()` в `desktop/src/`.
На Android воспроизведение работает напрямую через `<audio>` (`src/lib/audio-android.ts`) и `navigator.mediaSession`, без локального прокси-сервера.
