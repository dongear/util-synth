# УТИЛЬ / 02 — Native VST3

Нативный инструмент macOS, отдельно от сайта. Пользовательский визуал УТИЛЬ
сохранён: встроенный офлайн WebView рисует интерфейс, а C++-движок отдает
аудио хосту без Web Audio или сетевых запросов. В VST3 сохранены 4 голосовых
блока, 5 цветов шума, 8 ударных, 16-шаговые паттерны, патч-кабели, эффекты,
ручная клавиатура и осциллограф. Синтез повторно реализован, поэтому тембры
не побитово совпадают с браузерным Tone.js.

## Сборка

Готовая сборка **только при успешном завершении** [Build UTIL 02 VST3 (macOS)](https://github.com/dongear/util-synth/actions/workflows/build-vst3-macos.yml).
В списке Artifacts скачайте `UTIL-02-VST3-macOS-universal` и следуйте
`INSTALL-RU.txt`. Сборка для macOS 12+ обеих архитектур, ad-hoc подпись,
без Apple notarization. Проект не включает лицензионный сертификат JUCE или
Apple Developer ID.

Локально на macOS с Xcode Command Line Tools, CMake и интернетом:
```sh
cmake -S native-plugin -B native-plugin/build -G Xcode \
  -DCMAKE_OSX_ARCHITECTURES="arm64;x86_64" -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0
cmake --build native-plugin/build --config Release --target Util02_VST3
```
JUCE 8.0.6 загружается через CMake FetchContent. Перед распространением
плагина ознакомьтесь с условиями JUCE 8 и лицензиями сторонних компонентов.

Файл assets/ui.html — встроенная предварительно собранная версия оригинальной
React-панели. Для обновления UI, из корня репозитория:
```sh
cd module-2
npm install
node --input-type=module -e "import('./src/store.js').then(({store})=>console.log(JSON.stringify({...store.get(),power:true})))" > ../native-plugin/assets/defaults.json
npx vite build --config ../native-plugin/vite.config.mjs
cp ../native-plugin/build-ui/index.html ../native-plugin/assets/ui.html
```
Встроенный JS-мост передаёт состояние и события. Нажатия, настройки и паттерны
передаются C++ через JUCE native integration. Между потоками конфигурация
передаётся тройным буфером; команды редактора — SPSC-очередью, область
секвенсора обрабатывается отсчёт за отсчётом. Никаких HTTP/localhost-серверов.

## Проверки
```sh
c++ -std=c++17 -O2 native-plugin/tests/dsp_test.cpp -o /tmp/util-dsp-test
/tmp/util-dsp-test
```
Тест проверяет 8 форм волн, 5 цветов шума, 8 ударных, маршруты и паттерны
при 44,1/48/96 кГц, без JUCE. UI bridge тестируется в Chromium с имитацией
хоста; настоящий VST3 требует проверки в Ableton Live. Автоматизируемые
параметры: Output, Cutoff A–D, Drum Saturation, Drum Delay. Все остальные
параметры сохраняются как состояние плагина (не отдельные host automation
parameters). 

### Локальная сборка без GitHub Actions

Если macOS-раннер стоит в очереди, скачайте ZIP всего репозитория и распакуйте.
В Terminal перейдите в каталог `native-plugin` и выполните
`bash build-macos.command`. Скрипт проверит инструменты Xcode и CMake,
соберёт VST3 для текущей архитектуры Mac и откроет папку `output` с архивом.
Он не меняет настройки безопасности и не устанавливает системные приложения.
