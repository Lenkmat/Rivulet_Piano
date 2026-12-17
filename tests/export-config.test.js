import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVideoCandidates,
  estimateBitrate,
  getExportQuality,
  getExportRenderSize,
  getExportResolution,
  getQuantizer,
  keyframeIntervalFrames,
  legacyBitrate,
  normalizeExportResolution
} from '../src/export/config.js';

test('export resolutions normalize and fall back', () => {
  assert.equal(normalizeExportResolution('4k'), '4k');
  assert.equal(normalizeExportResolution('1440p'), '1440p');
  assert.equal(normalizeExportResolution('unknown'), '1080p');
  assert.deepEqual(getExportResolution('1080p'), { width: 1920, height: 1080, label: '1080p' });
  assert.equal(getExportResolution('bad').width, 1920);
});

test('high quality supersamples up to 3840x2160', () => {
  const p1080 = getExportRenderSize(1920, 1080, 'high');
  assert.deepEqual(p1080, { width: 3840, height: 2160, supersample: 2 });
  const p1440 = getExportRenderSize(2560, 1440, 'high');
  assert.deepEqual(p1440, { width: 3840, height: 2160, supersample: 1.5 });
  const p4k = getExportRenderSize(3840, 2160, 'high');
  assert.deepEqual(p4k, { width: 3840, height: 2160, supersample: 1 });
  const standard = getExportRenderSize(1920, 1080, 'standard');
  assert.deepEqual(standard, { width: 1920, height: 1080, supersample: 1 });
});

test('bitrate scales with quality, resolution and fps with caps', () => {
  const high30 = estimateBitrate(1920, 1080, 30, 'high');
  const standard30 = estimateBitrate(1920, 1080, 30, 'standard');
  assert.ok(high30 > standard30);
  assert.ok(high30 >= 14_000_000 && high30 <= 20_000_000);
  assert.ok(estimateBitrate(1920, 1080, 60, 'high') > high30);
  const high4k60 = estimateBitrate(3840, 2160, 60, 'high');
  assert.ok(high4k60 <= getExportQuality('high').maxBitrate);
  assert.ok(high4k60 >= 50_000_000);
});

test('quantizer rises with pixel count and stays valid', () => {
  const q1080 = getQuantizer(1920, 1080, 'high');
  const q1440 = getQuantizer(2560, 1440, 'high');
  const q4k = getQuantizer(3840, 2160, 'high');
  assert.ok(q1080 >= 16 && q1080 <= 24);
  assert.ok(q1440 > q1080);
  assert.ok(q4k > q1440);
  assert.ok(getQuantizer(1920, 1080, 'standard') > q1080);
});

test('keyframe interval is about two seconds', () => {
  assert.equal(keyframeIntervalFrames(30), 60);
  assert.equal(keyframeIntervalFrames(60), 120);
});

test('video candidates try constant quality first and keep compatible fallback', () => {
  const candidates = buildVideoCandidates({ width: 1920, height: 1080, fps: 60, quality: 'high' });
  assert.ok(candidates.length >= 6);
  const first = candidates[0];
  assert.equal(first.config.bitrateMode, 'quantizer');
  assert.equal(first.config.latencyMode, 'quality');
  assert.equal(first.config.avc.format, 'avc');
  assert.equal(first.config.colorSpace.primaries, 'bt709');
  assert.equal(first.quantizer, getQuantizer(1920, 1080, 'high'));
  const vbrQuality = candidates.find((item) => item.config.bitrateMode === 'variable' && item.config.latencyMode === 'quality');
  assert.ok(vbrQuality);
  assert.equal(vbrQuality.config.bitrate, estimateBitrate(1920, 1080, 60, 'high'));
  const fallback = candidates[candidates.length - 1];
  assert.equal(fallback.config.latencyMode, 'realtime');
  assert.equal(fallback.config.bitrateMode, 'variable');
  assert.equal(fallback.config.colorSpace, undefined);
  assert.equal(fallback.config.bitrate, legacyBitrate(1920, 1080, 60));
  assert.equal(legacyBitrate(1920, 1080, 60), Math.round(1920 * 1080 * 3.2 * 2));
});
