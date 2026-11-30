const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { pool } = require('./db');
const { requireAuth, requireRole } = require('./jwt');
const storage = require('./storage');

const router = express.Router();

/* ---------- Хранилище файлов ----------
   Файлы принимаются в память (не сразу на диск), а дальше:
   - если настроено облачное хранилище Backblaze B2 (см. storage.js) — файл
     уходит туда, это надежный вариант для продакшена (переживает редеплои);
   - если не настроено — как раньше, сохраняется на диск сервера (uploads/),
     этого достаточно для разработки/теста. */
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
/* Лимит намеренно не убран совсем, хоть и сильно увеличен (с 15 до 40 МБ) —
   файл целиком держится в оперативной памяти сервера, пока не сохранится
   (см. storage: multer.memoryStorage() ниже), и совсем без ограничения один
   огромный файл (или несколько одновременных загрузок) мог бы забить всю
   память сервера и уронить его для всех — то есть вызвать точно такой же
   краш, какой мы только что чинили с историей отчетов. 40 МБ — с большим
   запасом покрывает даже самое крупное фото с телефона в полном разрешении. */
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (req, file, cb) => cb(null, ACCEPTED.includes(file.mimetype)),
});

/* ---------- Middleware-обертка над multer ----------
   Раньше upload.array(...) стоял прямо в цепочке middleware у роута. Проблема:
   когда multer сам отклоняет файл (например, превышен лимит 15 МБ — а это
   реально происходит с фото в полном разрешении с телефона), он кидает
   ошибку ДО того, как успевает выполниться try/catch внутри обработчика
   роута ниже. Эта ошибка уходила в дефолтный обработчик Express — и в
   зависимости от обстоятельств либо не долетала до фронтенда нормальным
   JSON-ответом (фронтенд в app.js показывает тогда общий текст "Ошибка
   запроса"), либо, что хуже, могла непредсказуемо повлиять на процесс
   целиком — именно так уже проявлял себя отдельный баг с DISTINCT/json
   (см. routes-reports.js). Оборачиваем multer вручную и сами ловим его
   ошибку — теперь при слишком большом файле человек увидит конкретное,
   понятное сообщение вместо непонятной "Ошибка запроса". */
function handleFileUpload(req, res, next) {
  upload.array('files', 10)(req, res, function (err) {
    if (err) {
      console.error('[uploads] multer error:', err.code || err.message, err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'Файл слишком большой (максимум 40 МБ). Сделайте фото с более низким качеством/разрешением или сожмите его перед отправкой.',
        });
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ error: 'Слишком много файлов за один раз (максимум 10).' });
      }
      return res.status(400).json({ error: 'Не удалось загрузить файл: ' + (err.message || 'ошибка загрузки') });
    }
    next();
  });
}

/* ---------- Загрузить вложение(я) к отчету ----------
   Возвращает id записей в report_files — их передают в fileIds при создании отчета
   (POST /api/reports), чтобы привязать уже загруженные файлы к новой записи. */
router.post('/', requireAuth, requireRole('sotr'), handleFileUpload, async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'Файлы не получены (PNG, JPEG, WebP или PDF)' });
  try {
    const inserted = [];
    for (const file of files) {
      const ext = path.extname(file.originalname) || (file.mimetype === 'application/pdf' ? '.pdf' : '.jpg');
      const key = crypto.randomUUID() + ext;
      const kind = file.mimetype === 'application/pdf' ? 'pdf' : 'image';

      const savedToCloud = await storage.uploadFile(key, file.buffer, file.mimetype);
      if (!savedToCloud) {
        const dir = path.join(__dirname, 'uploads');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, key), file.buffer);
      }

      const url = '/uploads/' + key;
      const result = await pool.query(
        // report_id временно NULL — привязывается при создании отчета
        `INSERT INTO report_files (report_id, kind, url, name)
         VALUES (NULL, $1, $2, $3) RETURNING id, kind, url, name`,
        [kind, url, file.originalname]
      );
      inserted.push(result.rows[0]);
    }
    res.status(201).json({ files: inserted });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Не удалось загрузить файлы' });
  }
});

module.exports = router;
