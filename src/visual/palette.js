export const PALETTE = {
  accent: '#1456F0',
  accentSoft: '#5B8DEF',
  accentLight: '#6D9BFF',
  warm: '#D09A55',
  coral: '#C97B7B',
  text: '#F2F5FA',
  muted: '#8B93A1',
  bg: '#06070A',
  whiteKey: '#E8EBF0',
  blackKey: '#0B0D12',
  line: 'rgba(255,255,255,0.09)',
  grid: 'rgba(255,255,255,0.05)',
  gridBeat: 'rgba(255,255,255,0.07)',
  hitLine: 'rgba(255,255,255,0.30)',
  noteGlow: 'rgba(20,86,240,0.32)'
};

let noteRanges = [];

export function setNoteColorRanges(ranges) {
  if (!Array.isArray(ranges)) {
    noteRanges = [];
    return;
  }
  noteRanges = ranges
    .filter((item) => item && Number.isFinite(Number(item.from)) && Number.isFinite(Number(item.to)) && item.color)
    .map((item) => ({
      from: Math.max(21, Math.min(108, Math.min(Number(item.from), Number(item.to)))),
      to: Math.max(21, Math.min(108, Math.max(Number(item.from), Number(item.to)))),
      color: String(item.color)
    }));
}

export function noteColor(midi) {
  const value = Math.max(21, Math.min(108, Number(midi) || 60));
  for (let index = noteRanges.length - 1; index >= 0; index--) {
    const range = noteRanges[index];
    if (value >= range.from && value <= range.to) return range.color;
  }
  if (value < 48) return PALETTE.warm;
  if (value < 72) return PALETTE.accent;
  if (value < 96) return PALETTE.accentLight;
  return '#A9C2FF';
}

export function smokeColor(midi) {
  return noteColor(midi);
}
