import express from 'express';
import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tutorialsDir = path.join(__dirname, '../../docs/tutorials');
const router = express.Router();

function slugFromFilename(filename) {
  return filename.replace(/\.md$/i, '');
}

function parseFrontmatter(raw) {
  if (!raw.startsWith('---')) return { meta: {}, content: raw.trim() };
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { meta: {}, content: raw.trim() };

  const meta = {};
  match[1].split(/\r?\n/).forEach((line) => {
    const separator = line.indexOf(':');
    if (separator === -1) return;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key) meta[key] = value;
  });

  return { meta, content: match[2].trim() };
}

function buildExcerpt(content) {
  const plain = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>#-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 180 ? `${plain.slice(0, 177)}...` : plain;
}

async function loadTutorials() {
  const entries = await readdir(tutorialsDir, { withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'));

  const tutorials = await Promise.all(files.map(async (file) => {
    const raw = await readFile(path.join(tutorialsDir, file.name), 'utf8');
    const { meta, content } = parseFrontmatter(raw);
    const slug = slugFromFilename(file.name);
    return {
      slug,
      title: meta.title || slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
      summary: meta.summary || buildExcerpt(content),
      order: Number.parseInt(meta.order, 10) || 999,
      updatedAt: meta.updated || null,
      markdown: content
    };
  }));

  return tutorials.sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
}

router.get('/', async (req, res) => {
  try {
    const tutorials = await loadTutorials();
    res.json({ tutorials: tutorials.map(({ markdown, ...tutorial }) => tutorial) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load tutorials.', details: error.message });
  }
});

router.get('/:slug', async (req, res) => {
  try {
    const tutorials = await loadTutorials();
    const tutorial = tutorials.find((item) => item.slug === req.params.slug);
    if (!tutorial) return res.status(404).json({ error: `Unknown tutorial "${req.params.slug}".` });
    res.json({ tutorial });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load tutorial content.', details: error.message });
  }
});

export default router;
