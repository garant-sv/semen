// Собирает страницу теста в один HTML-файл: для версии внутри Claude и для отправки файлом.
// Запуск: node kompas/tools/make-single.mjs [куда положить]   (по умолчанию kompas/dist/kompas.html)
// Сайт этим файлом не пользуется: на сервер уходит папка site как есть.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, 'site', f), 'utf8');
const out = resolve(process.argv[2] ?? join(root, 'dist', 'kompas.html'));

let html = read('index.html');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error('в index.html не найдено: ' + from);
  html = html.replace(from, () => to);
};
// В одном файле шрифты берём с Google Fonts: внутри Claude это разрешено, а встраивать их сюда тяжело.
swap('<link rel="stylesheet" href="fonts.css">',
  '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
  '<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Onest:wght@400;500;700&display=swap" rel="stylesheet">');
swap('<link rel="icon" href="favicon.svg" type="image/svg+xml">\n', '');
swap('<link rel="stylesheet" href="styles.css">', '<style>\n' + read('styles.css') + '</style>');
// QR-код нужен только на сайте, поэтому qr.js сюда не входит. Остальное — в одной области видимости.
swap('<script src="qr.js"></script>\n', '');
swap('<script src="data.js"></script>\n<script src="missions.js"></script>\n<script src="logic.js"></script>\n<script src="app.js"></script>',
  '<script>\n(function(){\n' + ['data.js', 'missions.js', 'logic.js', 'app.js'].map(read).join('\n').replace(/<\/script/gi, '<\\/script') + '\n})();\n</script>');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log('Готово:', out, Math.round(html.length / 1024) + ' КБ');
