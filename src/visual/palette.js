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

export function noteColor(midi) {
  const value = Math.max(21, Math.min(108, Number(midi) || 60));
  if (value < 48) return PALETTE.warm;
  if (value < 72) return PALETTE.accent;
  if (value < 96) return PALETTE.accentLight;
  return '#A9C2FF';
}

export function smokeColor(midi) {
  return noteColor(midi);
}
