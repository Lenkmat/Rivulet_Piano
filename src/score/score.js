import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import writeXml from '@audio/musicxml';
import JSZip from 'jszip';

export function createScore() {
  let osmd = null;
  let container = null;
  let loaded = false;
  let bpm = 120;
  let cursorTimes = [];
  let cursorIndex = -1;
  let lastError = '';

  function init(element) {
    if (osmd || !element) return;
    container = element;
    osmd = new OpenSheetMusicDisplay(container, {
      autoResize: false,
      backend: 'svg',
      renderSingleHorizontalStaffline: true,
      followCursor: true,
      drawingParameters: 'compacttight',
      cursorsOptions: [{ type: 0, color: '#1456F0', alpha: 0.22, follow: true }]
    });
    const rules = osmd.EngravingRules;
    if (rules) {
      rules.RenderTitle = false;
      rules.RenderComposer = false;
      rules.RenderSubtitle = false;
      rules.PageLeftMargin = 0.1;
      rules.PageRightMargin = 0.1;
      rules.PageTopMargin = 0;
      rules.PageBottomMargin = 0;
      rules.StaffDistance = 4;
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
      const beatsPerSecond = Math.max(1, bpm) / 60;
      for (let guard = 0; guard < 5000; guard++) {
        const stamp = cursor.Iterator?.currentTimeStamp;
        cursorTimes.push((stamp ? stamp.RealValue : 0) / beatsPerSecond);
        if (cursor.Iterator?.EndReached) break;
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
      await osmd.load(xml);
      bpm = nextBpm;
      osmd.render();
      buildCursorTimes();
      loaded = true;
      lastError = '';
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
      { bpm: song.bpm || 120, title: song.title || '', timeSignature: [4, 4], quantize: 16 }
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
        const entry = files.find((item) => /\.musicxml$/i.test(item.name)) ||
          files.find((item) => /\.xml$/i.test(item.name)) || files[0];
        if (!entry) return false;
        xml = await entry.async('text');
      } else {
        xml = await file.text();
      }
      return await loadXml(xml, bpm);
    } catch (error) {
      console.warn('无法读取谱面文件', error);
      return false;
    }
  }

  function update(songTime) {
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
  }

  function clear() {
    try {
      osmd?.clear();
    } catch {
      /* ignore */
    }
    loaded = false;
    cursorTimes = [];
    cursorIndex = -1;
    if (container) container.replaceChildren();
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
