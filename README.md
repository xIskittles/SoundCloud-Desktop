<h1 align="center">SoundCloud Desktop — xIskittles Fork</h1>

<p align="center">
  <b>Минималистичный десктопный клиент SoundCloud для Windows.</b><br>
  Плоский дизайн без визуального шума, плавная прокрутка больших списков и ничего лишнего.
</p>

<p align="center">
  <a href="https://github.com/xIskittles/SoundCloud-Desktop/releases/latest">
    <img src="https://img.shields.io/badge/Скачать_для_Windows-1DB954?style=for-the-badge&logo=windows&logoColor=white" alt="Скачать для Windows"/>
  </a>
</p>

<p align="center">
  <a href="https://github.com/xIskittles/SoundCloud-Desktop/releases/latest">
    <img src="https://img.shields.io/github/v/release/xIskittles/SoundCloud-Desktop?style=flat-square&color=1d1d20&label=version" alt="Version"/>
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-1d1d20?style=flat-square" alt="License"/>
  </a>
  <a href="https://github.com/zxcloli666/SoundCloud-Desktop">
    <img src="https://img.shields.io/badge/upstream-zxcloli666%2FSoundCloud--Desktop-1d1d20?style=flat-square" alt="Upstream"/>
  </a>
</p>

---

## Что изменено в этом форке

Этот репозиторий — переработанный форк [zxcloli666/SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop) с упором на чистый плоский интерфейс, производительность и удобство ежедневного прослушивания.

### Дизайн и интерфейс
- **Единый плоский стиль без обводок и теней** во всём приложении — главная, библиотека, лайки, плейлисты, поиск, артист, очередь, док-плеер, настройки, модальные окна и полноэкранный режим текста песни.
- **Сбалансированная тёмная палитра** с чётким разделением слоёв (`#08080a` холст → `#141416` островки и панели → `#1d1d20` контролы → `#252529` меню и поповеры) и единой системой скруглений (`16 / 12 / 8 / 6 px`).
- **Атмосферный фон из обложки**:
  - На **Главной** и в **полноэкранном плеере (текст песни)** — локализованная цветовая аура обложки строго по центру плеера.
  - На остальных страницах (**Лайки, Библиотека, Плейлисты, Поиск, Артист**) — мягкий верхний градиент в доминантном цвете обложки, плавно уходящий в основной тёмный фон.
- **Плотная адаптивная Главная**: «Волна» и «Далее» тянутся до нижней горизонтальной полки с единым зазором, плавный переход «Далее» → «Очередь» без сдвига плеера и плавное затухание контента при скролле сверху и снизу.
- **Настройки и иконки**: переработанные пресеты цветов (Тёмная, Spotify, SoundCloud, Океан, Лес, Малиновая + Своя), 3 минималистичные геометрические иконки приложения (SoundCloud, Тёмная, Под цвет темы).

### Производительность и стабильность
- **Плавный скролл на 144/165 Гц** в больших списках (лайки, плейлисты, очередь, артисты): убран искусственный лимит FPS, исправлена блокировка записи offline-index и отключены тяжёлые live-эффекты `backdrop-filter`.
- **Фикс дублей в очереди и «Далее»**: дедупликация треков по `urn` во всех операциях с очередью, автопродолжении и при восстановлении сессии.
- **Чистый клиент без лишнего**: вырезаны встроенный чат, голосовой ассистент, статистика прослушиваний, телеметрия/отчёты об ошибках и заблокированные подпиской Star-элементы.

---

## Установка (Windows)

Скачай последнюю версию со страницы [Releases](https://github.com/xIskittles/SoundCloud-Desktop/releases/latest):
- **`SoundCloud-Desktop-Setup.exe`** — установщик Windows (NSIS), рекомендуемый вариант.
- **`soundcloud-desktop.exe`** — портативный исполняемый файл без установки.

---

## Сборка из исходников

Требуются **Node.js 20+**, **pnpm (via corepack)**, **Rust** и **Visual Studio Build Tools (MSVC + LLVM + Ninja)**.

```bash
cd desktop
corepack pnpm install
corepack pnpm build
corepack pnpm tauri build --bundles nsis
```

---

## Благодарности

- Оригинальный проект: [zxcloli666/SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop)
- Лицензия: [MIT](LICENSE)
