const tutorialListEl = document.getElementById('tutorial-list');
const articleMetaEl = document.getElementById('article-meta');
const articleTitleEl = document.getElementById('article-title');
const articleBodyEl = document.getElementById('article-body');

let tutorials = [];
let activeSlug = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseInline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function markdownToHtml(markdown) {
  const lines = markdown.split(/\r?\n/);
  const html = [];
  let inList = false;
  let inCode = false;
  let codeLines = [];

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  const closeCode = () => {
    if (inCode) {
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      inCode = false;
      codeLines = [];
    }
  };

  lines.forEach((line) => {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        closeCode();
      } else {
        closeList();
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (!line.trim()) {
      closeList();
      return;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${parseInline(headingMatch[2])}</h${level}>`);
      return;
    }

    const listMatch = line.match(/^[-*]\s+(.*)$/);
    if (listMatch) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${parseInline(listMatch[1])}</li>`);
      return;
    }

    closeList();
    html.push(`<p>${parseInline(line)}</p>`);
  });

  closeList();
  closeCode();
  return html.join('');
}

function renderTutorialList() {
  tutorialListEl.innerHTML = tutorials.map((tutorial) => `
    <button type="button" class="${tutorial.slug === activeSlug ? 'is-active' : ''}" data-slug="${tutorial.slug}">
      <strong>${escapeHtml(tutorial.title)}</strong>
      <span>${escapeHtml(tutorial.summary)}</span>
    </button>
  `).join('');
}

function renderArticle(tutorial) {
  articleTitleEl.textContent = tutorial.title;
  articleMetaEl.innerHTML = [
    `<span class="article-chip">Tutorial</span>`,
    tutorial.updatedAt ? `<span class="article-chip">Updated ${escapeHtml(tutorial.updatedAt)}</span>` : ''
  ].join('');
  articleBodyEl.innerHTML = markdownToHtml(tutorial.markdown || '');
}

async function loadTutorial(slug, pushState = true) {
  const response = await fetch(`/api/tutorials/${encodeURIComponent(slug)}`);
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.details || payload?.error || `Tutorial request failed (${response.status})`);
  }

  activeSlug = slug;
  renderTutorialList();
  renderArticle(payload.tutorial);

  if (pushState) {
    const url = new URL(window.location.href);
    url.searchParams.set('slug', slug);
    window.history.replaceState({}, '', url);
  }
}

async function boot() {
  try {
    const response = await fetch('/api/tutorials');
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.details || payload?.error || `Tutorial list failed (${response.status})`);

    tutorials = payload.tutorials || [];
    if (!tutorials.length) {
      tutorialListEl.innerHTML = '<div class="empty-state">No tutorial articles yet.</div>';
      articleTitleEl.textContent = 'No tutorials yet';
      articleBodyEl.innerHTML = '<div class="empty-state">Add Markdown files to <code>docs/tutorials</code> to publish them here.</div>';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const requestedSlug = params.get('slug');
    const initialSlug = tutorials.some((item) => item.slug === requestedSlug) ? requestedSlug : tutorials[0].slug;
    activeSlug = initialSlug;
    renderTutorialList();
    await loadTutorial(initialSlug, false);
  } catch (error) {
    articleTitleEl.textContent = 'Tutorials unavailable';
    articleBodyEl.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

tutorialListEl.addEventListener('click', (event) => {
  const button = event.target.closest('[data-slug]');
  if (!button) return;
  loadTutorial(button.dataset.slug).catch((error) => {
    articleTitleEl.textContent = 'Tutorial unavailable';
    articleBodyEl.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  });
});

boot();
