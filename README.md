# S.E-Portia

Публичный сайт устава Portia: https://sdqwqsdawqd.github.io/S.E-Portia/

Обычный Vite-проект на чистом JavaScript. Две страницы: `index.html` (сайт и редактор) и `owner-login.html` (вход владельца).

## Где живёт текст

Текст устава **не хранится в коде**. Он лежит в Supabase (таблица `charter_state`, история — `charter_revisions`), а страница получает его при открытии. В репозитории нет ни HTML-файлов разделов, ни текста устава.

## Как загружается страница

1. Показывается заставка.
2. Сайт запрашивает текст из Supabase.
3. Если Supabase не ответил за отведённое время, берётся `charter-backup.json` — резервная копия, которую создаёт сборка. Она обновляется при каждой публикации и раз в сутки.

## Как править устав

1. Откройте `owner-login.html` на сайте и введите почту владельца.
2. Перейдите по ссылке из письма — откроется `index.html?edit=1` с редактором.
3. Правьте текст и нажмите «Сохранить». Посетители увидят изменение без перезагрузки.

Подробности по кнопкам: [docs/editor-guide.md](docs/editor-guide.md).

## Как публикуется сайт

Публикует GitHub Actions (`.github/workflows/pages.yml`):

- при каждом push в `main`;
- каждый день в 03:00 UTC — чтобы обновилась резервная копия текста;
- вручную: Actions → «Публикация сайта» → Run workflow.

Шаги: `npm ci` → `npx vitest run` → выгрузка `public/charter-backup.json` из Supabase → `npm run build` → публикация папки `dist` на GitHub Pages. Если юнит-тесты упали, сайт не обновится. Правка устава через редактор публикации не требует: текст берётся из Supabase напрямую.

## Локальная разработка

```
npm install
npm run dev      # сервер разработки, адрес http://localhost:5173/S.E-Portia/
npm test         # выгрузка текста из Supabase + юнит-тесты (vitest)
npm run e2e      # браузерные тесты (Playwright)
npm run build    # сборка в dist/
npx vite preview # просмотр сборки
```

`npm test` перед запуском выгружает живой текст в `tests/fixtures/live/` (папка в `.gitignore`). Нужен интернет.
