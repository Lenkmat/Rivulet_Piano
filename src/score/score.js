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

  function fitVertical(maxHeight = Math.max(120, Math.round(window.innerHeight * 0.4))) {
    if (!container) return;
    const strip = container.parentElement;
    let metrics = measureVertical();
    if (!metrics) return;
    const target = Math.min(maxHeight, Math.max(96, Math.round(metrics.height + 12)));
    if (strip) strip.style.height = `${target}px`;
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
      const maxHeight = Math.max(120, Math.round(window.innerHeight * 0.4));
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
      }
      if (container) {
        const cursorRect = cursor.cursorElement?.getBoundingClientRect?.();
        const box = container.getBoundingClientRect();
        if (cursorRect && box.width > 0) {
          const target = container.scrollLeft + (cursorRect.left - box.left) - box.width * 0.34;
          const clamped = Math.max(0, Math.min(container.scrollWidth - box.width, target));
          if (!scrollReady) {
            container.scrollLeft = clamped;
            scrollReady = true;
          } else {
            const factor = 1 - Math.exp(-Math.max(0, dt) * 7);
            container.scrollLeft += (clamped - container.scrollLeft) * factor;
          }
        }
      }
    } catch {
      /* cursor may be unavailable before render */
    }
  }

  function reset() {
    try {
      osmd?.cursor?.reset();
    } catch {
      /* ignore */
    }
    cursorIndex = -1;
    scrollReady = false;
  }

  function clear() {
    try {
      osmd?.clear();
    } catch {
      /* ignore */
    }
    loaded = false;
    lastError = '';
    cursorTimes = [];
    cursorIndex = -1;
    allNotes = [];
    scrollReady = false;
    if (container) {
      container.replaceChildren();
      container.scrollLeft = 0;
      container.scrollTop = 0;
      if (container.parentElement) container.parentElement.style.height = '';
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
    error: () => lastError,
    setBpm: (value) => { bpm = value || 120; }
  };
}
