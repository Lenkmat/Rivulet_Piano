export const REFERENCE_LAYOUT = { width: 1280, height: 720 };

export const EXPORT_RESOLUTIONS = {
  '1080p': { width: 1920, height: 1080, label: '1080p' },
  '1440p': { width: 2560, height: 1440, label: '1440p' },
  '4k': { width: 3840, height: 2160, label: '4K' }
};

export const EXPORT_QUALITIES = {
  high: {
    label: '高画质',
    bpp: 0.24,
    maxBitrate: 60_000_000,
    minBitrate: 8_000_000,
    maxInternalWidth: 3840,
    quantizer: { base: 18, byPixels: [[3840 * 2160, 2], [2560 * 1440, 1]] }
  },
  standard: {
    label: '标准',
    bpp: 0.12,
    maxBitrate: 40_000_000,
    minBitrate: 6_000_000,
    maxInternalWidth: 0,
    quantizer: { base: 22, byPixels: [[3840 * 2160, 2], [2560 * 1440, 1]] }
  }
};

export function normalizeExportResolution(value) {
  return value === '1440p' || value === '4k' ? value : '1080p';
}

export function getExportResolution(value) {
  return EXPORT_RESOLUTIONS[normalizeExportResolution(value)];
}

export function getExportQuality(value) {
  return EXPORT_QUALITIES[value] || EXPORT_QUALITIES.high;
}

export function getExportRenderSize(width, height, quality = 'high') {
  const outW = Math.max(2, Math.round(width));
  const outH = Math.max(2, Math.round(height));
  const preset = getExportQuality(quality);
  let renderW = outW;
  let renderH = outH;
  if (preset.maxInternalWidth > 0 && outW < preset.maxInternalWidth) {
    renderW = Math.min(preset.maxInternalWidth, Math.round(outW * (preset.maxInternalWidth / outW)));
    renderH = Math.round((renderW * outH) / outW);
    renderW -= renderW % 2;
    renderH -= renderH % 2;
  }
  return { width: renderW, height: renderH, supersample: renderW / outW };
}

export function estimateBitrate(width, height, fps, quality = 'high') {
  const preset = getExportQuality(quality);
  const bits = width * height * fps * preset.bpp;
  return Math.round(Math.min(preset.maxBitrate, Math.max(preset.minBitrate, bits)));
}

export function getQuantizer(width, height, quality = 'high') {
  const preset = getExportQuality(quality);
  const pixels = width * height;
  let value = preset.quantizer.base;
  for (const [threshold, bump] of preset.quantizer.byPixels) {
    if (pixels >= threshold) {
      value += bump;
      break;
    }
  }
  return value;
}

export function keyframeIntervalFrames(fps) {
  return Math.max(1, Math.round(fps * 2));
}

export function legacyBitrate(width, height, fps) {
  const scale = fps / 30;
  const estimate = width * height * 3.2 * scale;
  return Math.round(Math.min(8_000_000 * scale, Math.max(4_000_000 * scale, estimate)));
}

export function videoCodecs(fps) {
  if (fps >= 60) return ['avc1.640032', 'avc1.64002a', 'avc1.4d0032', 'avc1.4d002a', 'avc1.420032', 'avc1.42002a'];
  return ['avc1.640028', 'avc1.4d0028', 'avc1.420028', 'avc1.64001f', 'avc1.4d001f', 'avc1.42001f'];
}

const BT709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

export function buildVideoCandidates({ width, height, fps, quality = 'high' }) {
  const codecs = videoCodecs(fps);
  const quantizer = getQuantizer(width, height, quality);
  const bitrate = estimateBitrate(width, height, fps, quality);
  const hardwareModes = ['prefer-hardware', 'no-preference'];
  const candidates = [];

  for (const codec of codecs) {
    for (const hardwareAcceleration of hardwareModes) {
      candidates.push({
        label: '恒定质量',
        detail: `QP ${quantizer}`,
        quantizer,
        hardwareAcceleration,
        config: {
          codec,
          width,
          height,
          framerate: fps,
          avc: { format: 'avc' },
          bitrateMode: 'quantizer',
          latencyMode: 'quality',
          hardwareAcceleration,
          colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }
        }
      });
    }
    for (const hardwareAcceleration of hardwareModes) {
      candidates.push({
        label: '高码率画质优先',
        detail: `${(bitrate / 1_000_000).toFixed(1)} Mbps`,
        hardwareAcceleration,
        config: {
          codec,
          width,
          height,
          framerate: fps,
          avc: { format: 'avc' },
          bitrate,
          bitrateMode: 'variable',
          latencyMode: 'quality',
          hardwareAcceleration,
          colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }
        }
      });
    }
  }

  const legacy = legacyBitrate(width, height, fps);
  for (const codec of codecs) {
    for (const hardwareAcceleration of hardwareModes) {
      candidates.push({
        label: '兼容模式',
        detail: `${(legacy / 1_000_000).toFixed(1)} Mbps`,
        legacy: true,
        hardwareAcceleration,
        config: {
          codec,
          width,
          height,
          framerate: fps,
          avc: { format: 'avc' },
          bitrate: legacy,
          bitrateMode: 'variable',
          latencyMode: 'realtime',
          hardwareAcceleration
        }
      });
    }
  }
  return candidates;
}
