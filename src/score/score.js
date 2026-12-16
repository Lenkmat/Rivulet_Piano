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
  let cursorIndex = -1;
  let allNotes = [];
  let lastError = '';
  let scrollReady = false;
  let scrollTarget = null;
  let exportData = null;
  let exportBg = null;
  let exportBgCtx = null;
  let exportSoftBg = null;
  let exportSoftBgCtx = null;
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

  function buildCursorTimes() {
    cursorTimes = [];
    cursorIndex = -1;
    const cursor = osmd?.cursor;
    if (!cursor) return;
    try {
      cursor.reset();
      cursor.show();
      let prevQuarter = 0;
      let seconds = 0;
      let prevBpm = cursor.Iterator?.CurrentBpm || bpm || 120;
      for (let guard = 0; guard < 20000; guard++) {
        const stamp = cursor.Iterator?.CurrentEnrolledTimestamp || cursor.Iterator?.currentTimeStamp;
        const quarter = (stamp ? stamp.RealValue : 0) * 4;
        if (!Number.isFinite(quarter) || quarter > 10000) break;
        const currentBpm = cursor.Iterator?.CurrentBpm || bpm || 120;
        if (quarter >= prevQuarter) {
          seconds += ((quarter - prevQuarter) * 60) / Math.max(1, prevBpm);
        }
        prevQuarter = quarter;
        if (seconds > 3600) break;
        cursorTimes.push(seconds);
        if (cursor.Iterator?.EndReached) break;
        prevBpm = currentBpm;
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

  async function rasterizeSvg(svgElement, width, height, scale = 1) {
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));
    const clone = svgElement.cloneNode(true);
    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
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
      let prevQuarter = 0;
      let seconds = 0;
      let prevBpm = cursor.Iterator?.CurrentBpm || bpm || 120;
      for (let guard = 0; guard < 20000; guard++) {
        const it = cursor.Iterator;
        const stamp = it?.CurrentEnrolledTimestamp || it?.currentTimeStamp;
        const quarter = (stamp ? stamp.RealValue : 0) * 4;
        if (!Number.isFinite(quarter) || quarter > 10000) break;
        const currentBpm = it?.CurrentBpm || bpm || 120;
        if (quarter >= prevQuarter) seconds += ((quarter - prevQuarter) * 60) / Math.max(1, prevBpm);
        prevQuarter = quarter;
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
        prevBpm = currentBpm;
        cursor.next();
      }
      const targetStripHeight = Math.max(40, Math.round(options.targetStripHeight || 378));
      const needed = Math.max(0.2, (targetStripHeight - 8) / height);
      const maxByDim = Math.min(30000 / Math.max(1, width), 30000 / Math.max(1, height));
      const maxByArea = Math.sqrt(16_000_000 / Math.max(1, width * height));
      const raster = Math.max(0.2, Math.min(2, needed * 1.1, maxByDim, maxByArea));
      paintAllNotes();
      const gray = await rasterizeSvg(svg, width, height, raster);
      for (const note of allNotes) {
        try {
          note.setColor(NOTE_ACTIVE, COLOR_OPTIONS);
          note.__rvOn = true;
        } catch {
          /* ignore */
        }
      }
      const white = await rasterizeSvg(svg, width, height, raster);
      paintAllNotes();
      cursor.reset();
      cursor.update();
      cursorIndex = -1;
      scrollReady = false;
      scrollTarget = null;
      cursorTimes = times;
      const sx = gray.width / Math.max(1, width);
      const sy = gray.height / Math.max(1, height);
      exportData = {
        gray,
        white,
        boxes: boxes.map((step) => step.map((box) => ({ x: box.x * sx, y: box.y * sy, w: box.w * sx, h: box.h * sy }))),
        xs: xs.map((x) => x * sx),
        width: gray.width,
        height: gray.height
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

  function blurLayer(source, canvasWidth, stripHeight, blurRadius, maskStops, canvas, targetCtx) {
    const sw = Math.max(16, Math.min(480, Math.round(canvasWidth / (2 * Math.max(1, blurRadius)))));
    const sh = Math.max(8, Math.round(sw * stripHeight / canvasWidth));
    canvas.width = sw;
    canvas.height = sh;
    targetCtx.clearRect(0, 0, sw, sh);
    targetCtx.drawImage(source, 0, 0, canvasWidth, stripHeight, 0, 0, sw, sh);
    targetCtx.globalCompositeOperation = 'destination-in';
    const mask = targetCtx.createLinearGradient(0, 0, 0, sh);
    for (const [pos, alpha] of maskStops) mask.addColorStop(pos, `rgba(0,0,0,${alpha})`);
    targetCtx.fillStyle = mask;
    targetCtx.fillRect(0, 0, sw, sh);
    targetCtx.globalCompositeOperation = 'source-over';
    return canvas;
  }

  function exportFrame(ctx, canvasWidth, canvasHeight, songTime, options = {}) {
    if (!exportData || !ctx) return;
    const { gray, white, boxes, xs, width: bw, height: bh } = exportData;
    const ratio = Math.max(0.1, Math.min(0.5, options.height ?? 0.35));
    const stripHeight = Math.max(1, Math.round(canvasHeight * ratio));
    const blur = Math.max(0, Math.min(16, options.blur ?? 6));
    const opacity = Math.max(0, Math.min(1, options.opacity ?? 1));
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
    if (blur > 0 && opacity > 0) {
      if (!exportBg) {
        exportBg = document.createElement('canvas');
        exportBgCtx = exportBg.getContext('2d');
        exportSoftBg = document.createElement('canvas');
        exportSoftBgCtx = exportSoftBg.getContext('2d');
      }
      const strong = blurLayer(
        ctx.canvas, canvasWidth, stripHeight, blur * 1.667,
        [[0, 1], [0.3, 1], [0.62, 0]], exportBg, exportBgCtx
      );
      const soft = blurLayer(
        ctx.canvas, canvasWidth, stripHeight, blur * 0.667,
        [[0, 0], [0.35, 1], [0.55, 1], [1, 0]], exportSoftBg, exportSoftBgCtx
      );
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(strong, 0, 0, canvasWidth, stripHeight);
      ctx.drawImage(soft, 0, 0, canvasWidth, stripHeight);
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
    const shade = ctx.createLinearGradient(0, 0, 0, stripHeight);
    const tint = opacity;
    shade.addColorStop(0, `rgba(6,7,10,${0.16 * tint})`);
    shade.addColorStop(0.45, `rgba(6,7,10,${0.06 * tint})`);
    shade.addColorStop(1, 'rgba(6,7,10,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, canvasWidth, stripHeight);
    ctx.drawImage(gray, sourceX, 0, sourceWidth, bh, 0, 4, sourceWidth * scale, drawHeight);
    for (const box of boxes[idx] || []) {
      const bx = Math.max(0, Math.min(bw, box.x));
      const by = Math.max(0, Math.min(bh, box.y));
      const boxWidth = Math.max(0, Math.min(bw - bx, box.w));
      const boxHeight = Math.max(0, Math.min(bh - by, box.h));
      if (boxWidth <= 0 || boxHeight <= 0) continue;
      const dx = bx * scale - scroll;
      const dy = 4 + by * scale;
      if (dx > canvasWidth || dx + boxWidth * scale < 0) continue;
      ctx.drawImage(white, bx, by, boxWidth, boxHeight, dx, dy, boxWidth * scale, boxHeight * scale);
    }
    ctx.restore();
  }

  function endExport() {
    exportData = null;
    exportBg = null;
    exportBgCtx = null;
    exportSoftBg = null;
    exportSoftBgCtx = null;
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
