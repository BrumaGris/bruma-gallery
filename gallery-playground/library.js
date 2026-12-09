import { makeTexture, textureLayers } from './renderer.js';
import testStills from './test-stills.json';

export const collection = testStills.map(({ id, file, version, series, duplicateGroup, palette }) => ({
  id, series, duplicateGroup, palette,
  url: import.meta.env.BASE_URL + 'stills/' + file + (version ? '?v=' + version : ''),
  artist: '', artistUrl: '', title: '',
}));

export function artistUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bruma-gallery-playground', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savedImports(works) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('library', works ? 'readwrite' : 'readonly');
      const store = tx.objectStore('library');
      const request = works ? store.put(works, 'images') : store.get('images');
      tx.oncomplete = () => resolve(works ? undefined : request.result ?? []);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export function createLibrary(onChange) {
  let works = [...collection];
  const ready = new Set();
  const pending = new Set();
  const failed = new Set();
  const pixels = new Map();
  let queue = [];
  let preparedLayout, preparedArea;
  let preview;
  let lastLookahead;
  let loading = 0;
  let renderer;
  const slots = new Map();

  function drain() {
    while (loading < 3 && queue.length) {
      const work = queue.shift();
      if (ready.has(work.id) || pending.has(work.id) || failed.has(work.id)) continue;
      pending.add(work.id);
      loading++;
      makeTexture(work.url).then((image) => {
        if (!slots.has(work.id)) return;
        pixels.set(work.id, image);
        ready.add(work.id);
        renderer?.upload(slots.get(work.id), image);
      }).catch(() => {
        if (slots.has(work.id)) failed.add(work.id);
      }).finally(() => {
        loading--;
        pending.delete(work.id);
        onChange();
        drain();
      });
    }
  }

  function replace(imports) {
    const previous = works.filter((work) => work.file);
    const keep = new Map(previous.map((work) => [work.id, work]));
    works = [...collection, ...imports.slice(0, textureLayers - 1 - collection.length).map((work) =>
      keep.get(work.id) ?? { ...work, url: URL.createObjectURL(work.file) })];
    slots.clear();
    works.forEach((work, index) => slots.set(work.id, index + 1));
    for (const work of previous) {
      if (slots.has(work.id)) continue;
      URL.revokeObjectURL(work.url);
      pixels.delete(work.id);
      ready.delete(work.id);
      failed.delete(work.id);
    }
    queue = [];
    preparedLayout = undefined;
  }
  replace([]);
  const sheet = new Image();
  sheet.fetchPriority = 'high';
  sheet.src = import.meta.env.BASE_URL + 'stills/field-preview.jpg?v=f5b5041d7f93';
  sheet.decode().then(() => {
    renderer?.setPreview(sheet);
    preview = sheet;
    onChange();
  }).catch(() => {}); // Individual photographs remain available if the sheet fails.

  return {
    replace,
    attach(next) {
      renderer = next;
      if (renderer && preview) renderer.setPreview(preview);
      if (renderer) for (const [id, image] of pixels) renderer.upload(slots.get(id), image);
    },
    prepare(layout, area, lookahead = 4) {
      if (layout === preparedLayout && lookahead === lastLookahead && area.firstColumn === preparedArea.firstColumn &&
          area.lastColumn === preparedArea.lastColumn && area.firstRow === preparedArea.firstRow &&
          area.lastRow === preparedArea.lastRow) return;
      lastLookahead = lookahead;
      preparedLayout = layout;
      preparedArea = { ...area };
      const visible = new Set();
      const nearby = new Set();
      for (let y = area.firstRow; y <= area.lastRow; y++) {
        const row = y * layout.columns;
        for (let x = area.firstColumn; x <= area.lastColumn; x++) visible.add(layout.cells[row + x]);
        for (let x = Math.max(0, area.firstColumn - Math.max(2, -lookahead)); x < area.firstColumn; x++) nearby.add(layout.cells[row + x]);
        for (let x = area.lastColumn + 1; x <= Math.min(layout.columns - 1, area.lastColumn + Math.max(2, lookahead)); x++) nearby.add(layout.cells[row + x]);
      }
      queue = [...new Set([...visible, ...nearby])].map((index) => works[index]);
      drain();
    },
    available(layout, area) {
      for (let y = area.firstRow; y <= area.lastRow; y++) {
        for (let x = area.firstColumn; x <= area.lastColumn; x++) {
          if (!this.layer(layout.cells[y * layout.columns + x])) return false;
        }
      }
      return true;
    },
    layer(index) {
      const id = works[index].id;
      if (ready.has(id)) return slots.get(id);
      if (preview && index < collection.length) return textureLayers + index;
      if (failed.has(id)) return slots.get(collection.find((work) => ready.has(work.id))?.id) ?? 0;
      return 0;
    },
    get works() { return works; },
    get loaded() { return ready.size; },
    get failed() { return failed.size; },
    get loading() { return loading; },
  };
}
