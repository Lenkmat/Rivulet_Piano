import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import writeXml from '@audio/musicxml';
import JSZip from 'jszip';

const NOTE_GRAY = '#9c9c9c';
const NOTE_ACTIVE = '#000000';
const COLOR_OPTIONS = {
  applyToNoteheads: true,
  applyToStem: true,
  applyToBeams: true,
  applyToFlag: true,
  applyToModifiers: true,
  applyToLedgerLines: true,
  applyToTies: true,
  applyToSlurs: true
};

export function createScore() {
  let osmd = null;
  let container = null;
  let loaded = false;
  let bpm = 120;
  let cursorTimes = [];
  let fermataMeasures = new Set();
  let cursorIndex = -1;
  let allNotes = [];
  let lastError = '';
  let scrollReady = false;
  let scrollTarget = null;
  let exportData = null;
  let exportBg = null;
  let exportBgCtx = null;
  let exportScroll = null;
  let exportLastSongTime = 0;

  function init(element) {
    if (osmd || !element) return;
    container = element;
    osmd = new OpenSheetMusicDisplay(container, {
      autoResize: false,
      backend: 'svg',
      renderSingleHorizontalStaffline: true,
      followCursor: false,
      drawingParameters: 'compacttight',
      cursorsOptions: [{ type: 0, color: '#000000', alpha: 0, follow: false }]
    });
    applyRules();
  }

  function applyRules() {
    if (!osmd) return;
    const rules = osmd.EngravingRules;
    if (!rules) return;
    rules.RenderTitle = false;
    rules.RenderComposer = false;
    rules.RenderSubtitle = false;
    rules.PageLeftMargin = 0.1;
    rules.PageRightMargin = 0.1;
    rules.PageTopMargin = 0;
    rules.PageBottomMargin = 0;
    rules.StaffDistance = 0.6;
    rules.BetweenStaffDistance = 0.6;
    rules.MinSkyBottomDistBetweenStaves = 0;
    rules.MinSkyBottomDistBetweenSystems = 0;
    rules.MinimumDistanceBetweenSystems = 0;
  }

  function collectGraphicalNotes() {
    const result = new Set();
    const measureList = osmd?.GraphicSheet?.MeasureList || [];
    for (const staffMeasures of measureList) {
      const measures = Array.isArray(staffMeasures) ? staffMeasures : [staffMeasures];
      for (const measure of measures) {
        for (const staffEntry of measure?.staffEntries || []) {
          for (const voiceEntry of staffEntry?.graphicalVoiceEntries || []) {
            for (const note of voiceEntry?.notes || []) result.add(note);
          }
        }
      }
    }
    return [...result];
  }

  function measureVertical() {
    if (!container) return null;
    const elements = container.querySelectorAll('.vf-stavenote, .vf-stave, .vf-brace');
    let top = Infinity;
    let bottom = -Infinity;
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (!rect.height) continue;
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }
    if (!Number.isFinite(top)) return null;
    return { top, bottom, height: bottom - top };
  }

  function fitVertical(maxHeight = Math.max(120, Math.round(window.innerHeight * 0.35))) {
    if (!container) return;
    const strip = container.parentElement;
    let metrics = measureVertical();
    if (!metrics) return;
    const target = Math.min(maxHeight, Math.max(96, Math.round(metrics.height + 12)));
    if (strip) strip.style.height = `${target}px`;
    document.documentElement.style.setProperty('--score-height', `${target}px`);
    metrics = measureVertical();
    const box = container.getBoundingClientRect();
    const offset = Math.max(0, (box.height - metrics.height) / 2);
    container.scrollTop = Math.max(0, metrics.top - box.top - offset);
  }

  function paintAllNotes() {
    allNotes = collectGraphicalNotes();
    for (const note of allNotes) {
      try {
        note.setColor(NOTE_GRAY, COLOR_OPTIONS);
        note.__rvOn = false;
      } catch {
        /* ignore individual note errors */
      }
    }
  }

  function paintActive(activeNotes) {
    const active = new Set(activeNotes || []);
    for (const note of allNotes) {
      const on = active.has(note);
      if (note.__rvOn === on) continue;
      try {
        note.setColor(on ? NOTE_ACTIVE : NOTE_GRAY, COLOR_OPTIONS);
        note.__rvOn = on;
      } catch {
        /* ignore */
      }
    }
  }

  function parseFermataMeasures(xml) {
    const result = new Set();
    if (typeof xml !== 'string' || !xml.includes('fermata')) return result;
    try {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const part = doc.querySelector('part');
      if (!part) return result;
      const measures = Array.from(part.children).filter((element) => element.tagName === 'measure');
      measures.forEach((measure, index) => {
        const fermatas = measure.getElementsByTagName('fermata');
        const namespaced = fermatas.length ? fermatas : measure.getElementsByTagNameNS('*', 'fermata');
        if (namespaced.length > 0) result.add(index);
      });
    } catch {
      /* ignore malformed XML */
    }
    return result;
  }

  function createTimelineClock(initialBpm) {
    let prevQuarter = 0;
    let seconds = 0;
    let prevBpm = Math.max(1, initialBpm || bpm || 120);
    let measureBpm = prevBpm;
    let prevMeasure = null;
    let measureStartQuarter = 0;
    let started = false;
    return {
      step(quarter, currentBpm, measureIndex) {
        const idx = Number.isFinite(measureIndex) ? measureIndex : null;
        const stepBpm = Math.max(1, currentBpm || prevBpm);
        if (!started) {
          started = true;
          prevMeasure = idx;
          measureStartQuarter = quarter;
          measureBpm = stepBpm;
          prevBpm = stepBpm;
        } else if (idx !== null && prevMeasure !== null && idx !== prevMeasure) {
          if (fermataMeasures.has(prevMeasure)) {
            const measureBeats = Math.max(0, quarter - measureStartQuarter);
            seconds += (measureBeats * 60) / Math.max(1, measureBpm);
          }
          prevMeasure = idx;
          measureStartQuarter = quarter;
          measureBpm = stepBpm;
        }
        if (quarter >= prevQuarter) seconds += ((quarter - prevQuarter) * 60) / Math.max(1, prevBpm);
        prevQuarter = quarter;
        prevBpm = stepBpm;
        return seconds;
      }
    };
  }

  function buildCursorTimes() {
    cursorTimes = [];
    cursorIndex = -1;
    const cursor = osmd?.cursor;
    if (!cursor) return;
    try {
      cursor.reset();
      cursor.show();
      const clock = createTimelineClock(cursor.Iterator?.CurrentBpm || bpm || 120);
      for (let guard = 0; guard < 20000; guard++) {
        const iterator = cursor.Iterator;
        const stamp = iterator?.CurrentEnrolledTimestamp || iterator?.currentTimeStamp;
        const quarter = (stamp ? stamp.RealValue : 0) * 4;
        if (!Number.isFinite(quarter) || quarter > 10000) break;
        const currentBpm = iterator?.CurrentBpm || bpm || 120;
        const seconds = clock.step(quarter, currentBpm, iterator?.CurrentMeasureIndex);
        if (seconds > 3600) break;
        cursorTimes.push(seconds);
        if (iterator?.EndReached) break;
        cursor.next();
      }
      cursor.reset();
      cursor.update();
    } catch {
      cursorTimes = [];
    }
  }

  async function loadXml(xml, nextBpm = 120) {
    if (!osmd) return false;
    try {
      fermataMeasures = parseFermataMeasures(typeof xml === 'string' ? xml : '');
      const sanitized = typeof xml === 'string'
        ? xml.replace(/<staff-distance>[^<]*<\/staff-distance>/g, '')
        : xml;
      await osmd.load(sanitized);
      bpm = nextBpm;
      applyRules();
      osmd.Zoom = 0.9;
      osmd.render();
      const maxHeight = Math.max(120, Math.round(window.innerHeight * 0.35));
      const metrics = measureVertical();
      if (metrics && container && metrics.height > maxHeight - 16) {
        const factor = (maxHeight - 16) / metrics.height;
        osmd.Zoom = Math.max(0.16, osmd.Zoom * factor);
        applyRules();
        osmd.render();
      }
      paintAllNotes();
      buildCursorTimes();
      fitVertical(maxHeight);
      loaded = true;
      lastError = '';
      scrollReady = false;
      return true;
    } catch (error) {
      console.warn('无法渲染谱表', error);
      lastError = String(error?.message || error);
      loaded = false;
      return false;
    }
  }

  function fromSong(song) {
    if (!song?.notes?.length) return Promise.resolve(false);
    const notes = song.notes.map((note) => ({
      time: note.start,
      duration: Math.max(0.03, note.end - note.start),
      midi: note.midi,
      velocity: Math.max(0.1, Math.min(1, note.velocity / 127))
    }));
    const xml = writeXml(
      { parts: [{ name: 'Piano', notes, clef: 'grand' }] },
      { bpm: song.bpm || 120, title: song.title || '', timeSignature: [4, 4], quantize: 32 }
    );
    return loadXml(xml, song.bpm || 120);
  }

  async function fromFile(file) {
    if (!file || !osmd) return false;
    try {
      const name = file.name.toLowerCase();
      let xml;
      if (name.endsWith('.mxl')) {
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        const files = Object.values(zip.files).filter((entry) => !entry.dir);
        let rootPath = '';
        const containerEntry = files.find((item) => /META-INF\/container\.xml$/i.test(item.name));
        if (containerEntry) {
          try {
            const text = await containerEntry.async('text');
            const match = text.match(/full-path\s*=\s*"([^"]+)"/i);
            if (match) rootPath = match[1];
          } catch {
            /* fall through to name search */
          }
        }
        const sizeOf = (item) => item?._data?.uncompressedSize || 0;
        const entry = (rootPath && files.find((item) => item.name === rootPath)) ||
          files.find((item) => /\.musicxml$/i.test(item.name)) ||
          files
            .filter((item) => /\.xml$/i.test(item.name) && !/META-INF/i.test(item.name))
            .sort((a, b) => sizeOf(b) - sizeOf(a))[0] ||
          files.find((item) => /\.xml$/i.test(item.name)) ||
          files[0];
        if (!entry) return false;
        xml = await entry.async('text');
      } else {
        xml = await file.text();
      }
      return await loadXml(xml, bpm);
    } catch (error) {
      console.warn('无法读取谱面文件', error);
      lastError = String(error?.message || error);
      return false;
    }
  }

  function update(songTime, dt = 0.016) {
    const cursor = osmd?.cursor;
    if (!loaded || !cursor || !cursorTimes.length) return;
    try {
      let index = cursorIndex < 0 ? 0 : cursorIndex;
      while (index + 1 < cursorTimes.length && cursorTimes[index + 1] <= songTime) {
        cursor.next();
        index++;
      }
      while (index > 0 && cursorTimes[index] > songTime) {
        cursor.previous();
        index--;
      }
      if (index !== cursorIndex || index === 0) {
        cursor.update();
        cursorIndex = index;
        paintActive(cursor.GNotesUnderCursor());
        if (container) {
          const cursorRect = cursor.cursorElement?.getBoundingClientRect?.();
          const box = container.getBoundingClientRect();
          if (cursorRect && box.width > 0) {
            const target = container.scrollLeft + (cursorRect.left - box.left) - box.width * 0.34;
            scrollTarget = Math.max(0, Math.min(container.scrollWidth - box.width, target));
            if (!scrollReady) {
              container.scrollLeft = scrollTarget;
              scrollReady = true;
            }
          }
        }
      }
      if (container && scrollTarget != null) {
        const factor = 1 - Math.exp(-Math.max(0, dt) * 7);
        container.scrollLeft += (scrollTarget - container.scrollLeft) * factor;
      }
    } catch {
      /* cursor may be unavailable before render */
    }
  }

  async function rasterizeSvgTile(svgElement, width, height, x0, x1, px0, px1, pxHeight) {
    const clone = svgElement.cloneNode(true);
    let vb = null;
    const baseViewBox = svgElement.getAttribute('viewBox');
    if (baseViewBox) {
      const parts = baseViewBox.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) vb = parts;
    }
    if (!vb) vb = [0, 0, width, height];
    const vx = vb[0] + (x0 / Math.max(1, width)) * vb[2];
    const vw = ((x1 - x0) / Math.max(1, width)) * vb[2];
    const outW = Math.max(1, px1 - px0);
    const outH = Math.max(1, pxHeight);
    clone.setAttribute('viewBox', `${vx} ${vb[1]} ${vw} ${vb[3]}`);
    clone.setAttribute('preserveAspectRatio', 'none');
    clone.setAttribute('width', String(outW));
    clone.setAttribute('height', String(outH));
    if (clone.style) {
      clone.style.width = `${outW}px`;
      clone.style.height = `${outH}px`;
    }
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      image.decoding = 'async';
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      ctx.filter = 'grayscale(1) invert(1) brightness(1.2)';
      ctx.drawImage(image, 0, 0, outW, outH);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function prepareExport(options = {}) {
    if (!osmd || !loaded || !container) return false;
    const svg = container.querySelector('svg');
    if (!svg) return false;
    try {
      const svgRect = svg.getBoundingClientRect();
      const width = Math.max(1, Math.round(svgRect.width));
      const height = Math.max(1, Math.round(svgRect.height));
      const boxes = [];
      const xs = [];
      const times = [];
      const cursor = osmd.cursor;
      cursor.reset();
      cursor.show();
      const clock = createTimelineClock(cursor.Iterator?.CurrentBpm || bpm || 120);
      for (let guard = 0; guard < 20000; guard++) {
        const it = cursor.Iterator;
        const stamp = it?.CurrentEnrolledTimestamp || it?.currentTimeStamp;
        const quarter = (stamp ? stamp.RealValue : 0) * 4;
        if (!Number.isFinite(quarter) || quarter > 10000) break;
        const currentBpm = it?.CurrentBpm || bpm || 120;
        const seconds = clock.step(quarter, currentBpm, it?.CurrentMeasureIndex);
        if (seconds > 3600) break;
        times.push(seconds);
        const gnotes = cursor.GNotesUnderCursor?.() || [];
        const stepBoxes = [];
        for (const note of gnotes) {
          const element = note.getSVGGElement?.() || note.getNoteheadSVGs?.()?.[0];
          if (!element) continue;
          const rect = element.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          stepBoxes.push({ x: rect.left - svgRect.left, y: rect.top - svgRect.top, w: rect.width, h: rect.height });
        }
        const cursorRect = cursor.cursorElement?.getBoundingClientRect?.();
        const cursorX = cursorRect ? cursorRect.left - svgRect.left : (stepBoxes[0]?.x ?? 0);
        xs.push(Math.max(0, cursorX));
        boxes.push(stepBoxes);
        if (it?.EndReached) break;
        cursor.next();
      }
      const targetStripHeight = Math.max(40, Math.round(options.targetStripHeight || 378));
      const needed = Math.max(0.2, (targetStripHeight - 8) / height);
      const TILE_LIMIT = 8192;
      const LAYER_PIXEL_BUDGET = 16_000_000;
      const maxByHeight = TILE_LIMIT / Math.max(1, height);
      const maxByArea = Math.sqrt(LAYER_PIXEL_BUDGET / Math.max(1, width * height));
      const raster = Math.max(0.2, Math.min(needed * 1.1, maxByHeight, maxByArea, 3.5));
      const fullW = Math.max(1, Math.round(width * raster));
      const fullH = Math.max(1, Math.round(height * raster));
      const tileCssWidth = Math.max(128, Math.floor(TILE_LIMIT / Math.max(0.2, raster)));
      const ranges = [];
      for (let x0 = 0; x0 < width; x0 += tileCssWidth) {
        const x1 = Math.min(width, x0 + tileCssWidth);
        const px0 = Math.round((x0 / width) * fullW);
        const px1 = Math.round((x1 / width) * fullW);
        if (px1 > px0) ranges.push({ x0, x1, px0, px1 });
      }
      paintAllNotes();
      const grayTiles = [];
      for (const range of ranges) {
        grayTiles.push(await rasterizeSvgTile(svg, width, height, range.x0, range.x1, range.px0, range.px1, fullH));
      }
      for (const note of allNotes) {
        try {
          note.setColor(NOTE_ACTIVE, COLOR_OPTIONS);
          note.__rvOn = true;
        } catch {
          /* ignore */
        }
      }
      const whiteTiles = [];
      for (const range of ranges) {
        whiteTiles.push(await rasterizeSvgTile(svg, width, height, range.x0, range.x1, range.px0, range.px1, fullH));
      }
      paintAllNotes();
      cursor.reset();
      cursor.update();
      cursorIndex = -1;
      scrollReady = false;
      scrollTarget = null;
      cursorTimes = times;
      const sx = fullW / Math.max(1, width);
      const sy = fullH / Math.max(1, height);
      exportData = {
        tiles: ranges.map((range, index) => ({ x: range.px0, gray: grayTiles[index], white: whiteTiles[index] })),
        boxes: boxes.map((step) => step.map((box) => ({ x: box.x * sx, y: box.y * sy, w: box.w * sx, h: box.h * sy }))),
        xs: xs.map((x) => x * sx),
        width: fullW,
        height: fullH
      };
      exportScroll = null;
      exportLastSongTime = 0;
      return true;
    } catch (error) {
      console.warn('无法准备导出谱表', error);
      exportData = null;
      return false;
    }
  }

  function exportFrame(ctx, canvasWidth, canvasHeight, songTime, options = {}) {
    if (!exportData || !ctx) return;
    const { tiles, boxes, xs, width: bw, height: bh } = exportData;
    const ratio = Math.max(0.1, Math.min(0.5, options.height ?? 0.35));
    const stripHeight = Math.max(1, Math.round(canvasHeight * ratio));
    const blur = Math.max(0, Math.min(16, options.blur ?? 6));
    const opacity = Math.max(0, Math.min(1, options.opacity ?? 1));
    const skipBackdrop = options.skipBackdrop === true;
    const times = cursorTimes;
    let idx = 0;
    if (times.length) {
      let lo = 0;
      let hi = times.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= songTime) {
          idx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
    }
    if (!skipBackdrop && blur > 0 && opacity > 0) {
      if (!exportBg) {
        exportBg = document.createElement('canvas');
        exportBgCtx = exportBg.getContext('2d');
      }
      const effectiveBlur = Math.max(1, blur * 1.9);
      const sampleWidth = Math.max(16, Math.min(480, Math.round(canvasWidth / (2 * effectiveBlur))));
      const sampleHeight = Math.max(8, Math.round(sampleWidth * stripHeight / canvasWidth));
      exportBg.width = sampleWidth;
      exportBg.height = sampleHeight;
      exportBgCtx.clearRect(0, 0, sampleWidth, sampleHeight);
      exportBgCtx.drawImage(ctx.canvas, 0, 0, canvasWidth, stripHeight, 0, 0, sampleWidth, sampleHeight);
      exportBgCtx.globalCompositeOperation = 'destination-in';
      const mask = exportBgCtx.createLinearGradient(0, 0, 0, sampleHeight);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.65, 'rgba(0,0,0,1)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      exportBgCtx.fillStyle = mask;
      exportBgCtx.fillRect(0, 0, sampleWidth, sampleHeight);
      exportBgCtx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(exportBg, 0, 0, canvasWidth, stripHeight);
      ctx.restore();
    }

    const scale = Math.max(0.01, (stripHeight - 8) / bh);
    const drawWidth = bw * scale;
    const drawHeight = bh * scale;
    const cursorX = (xs[idx] ?? 0) * scale;
    const maxScroll = Math.max(0, drawWidth - canvasWidth);
    const target = Math.max(0, Math.min(maxScroll, cursorX - canvasWidth * 0.34));
    if (exportScroll == null) {
      exportScroll = target;
      exportLastSongTime = songTime;
    } else {
      const dt = Math.max(0, Math.min(0.12, songTime - exportLastSongTime));
      exportLastSongTime = songTime;
      if (dt > 0) exportScroll += (target - exportScroll) * (1 - Math.exp(-dt * 7));
    }
    exportScroll = Math.max(0, Math.min(maxScroll, exportScroll));
    const scroll = exportScroll;
    const sourceX = Math.min(Math.max(0, scroll / scale), Math.max(0, bw - 1));
    const sourceWidth = Math.min(bw - sourceX, canvasWidth / scale);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth, stripHeight);
    ctx.clip();
    if (!skipBackdrop) {
      const shade = ctx.createLinearGradient(0, 0, 0, stripHeight);
      const tint = opacity;
      shade.addColorStop(0, `rgba(6,7,10,${0.16 * tint})`);
      shade.addColorStop(0.45, `rgba(6,7,10,${0.06 * tint})`);
      shade.addColorStop(1, 'rgba(6,7,10,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, canvasWidth, stripHeight);
    }
    const visibleLeft = sourceX;
    const visibleRight = sourceX + sourceWidth;
    for (const tile of tiles) {
      const tileWidth = tile.gray.width;
      const left = Math.max(visibleLeft, tile.x);
      const right = Math.min(visibleRight, tile.x + tileWidth);
      if (right <= left) continue;
      const sx = left - tile.x;
      const sw = right - left;
      ctx.drawImage(tile.gray, sx, 0, sw, bh, left * scale - scroll, 4, sw * scale, drawHeight);
    }
    for (const box of boxes[idx] || []) {
      const bx0 = Math.max(0, Math.min(bw, box.x));
      const bx1 = Math.max(0, Math.min(bw, box.x + box.w));
      const by0 = Math.max(0, Math.min(bh, box.y));
      const by1 = Math.max(0, Math.min(bh, box.y + box.h));
      if (bx1 <= bx0 || by1 <= by0) continue;
      if (bx0 * scale - scroll > canvasWidth || bx1 * scale - scroll < 0) continue;
      const sh = by1 - by0;
      for (const tile of tiles) {
        const tileWidth = tile.white.width;
        const left = Math.max(bx0, tile.x);
        const right = Math.min(bx1, tile.x + tileWidth);
        if (right <= left) continue;
        const sx = left - tile.x;
        const sw = right - left;
        ctx.drawImage(
          tile.white, sx, by0, sw, sh,
          left * scale - scroll, 4 + by0 * scale,
          sw * scale, sh * scale
        );
      }
    }
    ctx.restore();
  }

  function endExport() {
    exportData = null;
    exportBg = null;
    exportBgCtx = null;
    exportScroll = null;
    exportLastSongTime = 0;
  }

  function reset() {
    try {
      osmd?.cursor?.reset();
    } catch {
      /* ignore */
    }
    cursorIndex = -1;
    scrollReady = false;
    scrollTarget = null;
  }

  function clear() {
    try {
      osmd?.clear();
    } catch {
      /* ignore */
    }
    loaded = false;
    lastError = '';
    scrollTarget = null;
    cursorTimes = [];
    fermataMeasures = new Set();
    cursorIndex = -1;
    allNotes = [];
    exportData = null;
    exportScroll = null;
    exportLastSongTime = 0;
    scrollReady = false;
    if (container) {
      container.replaceChildren();
      container.scrollLeft = 0;
      container.scrollTop = 0;
      if (container.parentElement) container.parentElement.style.height = '';
      document.documentElement.style.setProperty('--score-height', '0px');
    }
  }

  return {
    init,
    fromSong,
    fromFile,
    update,
    reset,
    clear,
    isLoaded: () => loaded,
    prepareExport,
    exportFrame,
    endExport,
    error: () => lastError,
    setBpm: (value) => { bpm = value || 120; }
  };
}
