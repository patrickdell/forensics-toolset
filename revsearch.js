/**
 * revsearch.js — Reverse image search
 * Opens external reverse image search services in a new tab.
 * The user uploads the image manually in each service.
 */

import { img } from './app.js';

const SERVICES = [
  { id: 'revsearch-google-btn', url: 'https://lens.google.com/upload' },
  { id: 'revsearch-tineye-btn', url: 'https://tineye.com' },
  { id: 'revsearch-yandex-btn', url: 'https://yandex.com/images' },
  { id: 'revsearch-baidu-btn',  url: 'https://image.baidu.com' },
];

export function initRevSearch() {
  SERVICES.forEach(({ id, url }) => {
    document.getElementById(id).addEventListener('click', () => {
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  });

  document.addEventListener('fts:loaded', setupRevSearch);
}

function setupRevSearch() {
  document.getElementById('revsearch-controls').style.display = img.file ? 'block' : 'none';
  document.getElementById('revsearch-status').style.display  = img.file ? 'none'  : 'block';
}
