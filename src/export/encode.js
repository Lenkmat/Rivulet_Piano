import { Muxer, StreamTarget } from 'mp4-muxer';
import { createSynth } from '../audio/synth.js';
import { formatTime, noteAudioEnd } from '../util.js';
import { createExportDisk } from './disk.js';
import { buildVideoCandidates, keyframeIntervalFrames } from './config.js';

const TAIL = 1.2;

function throwIfAborted(signal) {
  if (signal?.aborted) throw new DOMException('已取消导出', 'AbortError');
}

function yieldToUi() {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

function createBackpressure() {
  let notify = () => {};
  return {
    notify() {
      notify();
    },
    wait(encoder, limit, failed) {
      failed();
      if (encoder.encodeQueueSize <= limit) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (encoder.encodeQueueSize <= limit) {
            notify = () => {};
            resolve();
            return;
          }
          notify = () => {};
          reject(new Error('视频编码超时，请换用最新版 Chrome 或 Edge 再试一次'));
        }, 20000);
        notify = () => {
          try {
            failed();
          } catch (error) {
            clearTimeout(timer);
            notify = () => {};
            reject(error);
            return;
          }
          if (encoder.encodeQueueSize <= limit) {
            clearTimeout(timer);
            notify = () => {};
            resolve();
          }
        };
      });
    }
  };
}

function closeEncoder(encoder) {
  try {
    if (encoder && encoder.state !== 'closed') encoder.close();
  } catch {
    /* already closed */
  }
}

async function firstSupported(kind, candidates) {
  const Encoder = kind === 'video' ? VideoEncoder : AudioEncoder;
  for (const config of candidates) {
    try {
      const support = await Encoder.isConfigSupported(config);
      if (!support.supported) continue;
      const chosen = { ...(support.config || config) };
      if (kind === 'video') chosen.avc = { format: 'avc' };
      return chosen;
    } catch {
      /* try the next profile */
    }
  }
  return null;
}

function colorSpaceVariants(candidate) {
  const variants = [candidate];
  if (candidate.config.colorSpace) {
    const config = { ...candidate.config };
    delete config.colorSpace;
    variants.push({ ...candidate, config });
  }
  return variants;
}

async function supportedVideoCandidate(candidate) {
  try {
    const support = await VideoEncoder.isConfigSupported(candidate.config);
    if (!support?.supported) return null;
    return { ...candidate, config: { ...(support.config || candidate.config), avc: { format: 'avc' } } };
  } catch {
    return null;
  }
}

function canConfigureEncoder(candidate) {
  let encoder = null;
  try {
    encoder = new VideoEncoder({ output() {}, error() {} });
    encoder.configure(candidate.config);
    return true;
  } catch {
    return false;
  } finally {
    try {
      if (encoder && encoder.state !== 'closed') encoder.close();
    } catch {
      /* ignore */
    }
  }
}

function probeQuantizerCandidate(candidate, canvas, frameUs) {
  return new Promise((resolve) => {
    let settled = false;
    let gotChunk = false;
    let encoder = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        if (encoder && encoder.state !== 'closed') encoder.close();
      } catch {
        /* ignore */
      }
      resolve(ok ? candidate : null);
    };
    const timer = setTimeout(() => finish(false), 2500);
    try {
      encoder = new VideoEncoder({
        output: () => {
          gotChunk = true;
        },
        error: () => finish(false)
      });
      encoder.configure(candidate.config);
      for (let index = 0; index < 2; index++) {
        const frame = new VideoFrame(canvas, {
          timestamp: index * frameUs,
          duration: frameUs,
          alpha: 'discard'
        });
        encoder.encode(frame, { keyFrame: index === 0, avc: { quantizer: candidate.quantizer } });
        frame.close();
      }
      encoder.flush().then(() => finish(gotChunk), () => finish(false));
    } catch {
      finish(false);
    }
  });
}

async function pickVideoEncoder({ width, height, fps, quality, canvas }) {
  const candidates = buildVideoCandidates({ width, height, fps, quality });
  const frameUs = Math.round(1e6 / fps);
  for (const candidate of candidates) {
    for (const variant of colorSpaceVariants(candidate)) {
      const supported = await supportedVideoCandidate(variant);
      if (!supported) continue;
      if (supported.quantizer != null) {
        const probed = await probeQuantizerCandidate(supported, canvas, frameUs);
        if (probed) return probed;
        continue;
      }
      if (canConfigureEncoder(supported)) return supported;
    }
  }
  return null;
}

async function pickAudioEncoder() {
  const aac = await firstSupported('audio', [{
    codec: 'mp4a.40.2',
    sampleRate: 48000,
    numberOfChannels: 2,
    bitrate: 256000
  }]);
  if (aac) return { config: aac, muxCodec: 'aac', label: 'AAC' };
  for (const bitrate of [192000, 128000]) {
    const opus = await firstSupported('audio', [{
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate
    }]);
    if (opus) return { config: opus, muxCodec: 'opus', label: 'Opus' };
  }
  return null;
}

async function renderSongAudio(song, { speed, volume, sampleRate, samples, onSlice, signal }) {
  const seconds = samples / sampleRate;
  const left = new Float32Array(samples);
  const right = new Float32Array(samples);
  const gain = Math.pow(Math.min(1, Math.max(0, volume)), 1.25);
  const slice = 8;
  const release = 2.3;
  const reverb = 3.2;
  const slices = Math.max(1, Math.ceil(seconds / slice));
  for (let index = 0; index < slices; index++) {
    throwIfAborted(signal);
    const sliceStart = index * slice;
    const sliceEnd = Math.min(seconds, sliceStart + slice);
    const notes = [];
    let audibleUntil = sliceEnd;
    for (const note of song.notes) {
      const when = note.start / speed;
      if (when < sliceStart || when >= sliceEnd) continue;
      notes.push(note);
      const audioEnd = noteAudioEnd(note);
      audibleUntil = Math.max(audibleUntil, when + Math.max(0.05, (audioEnd - note.start) / speed) + release);
    }
    onSlice?.((index + 1) / slices);
    if (!notes.length) {
      await yieldToUi();
      continue;
    }
    const renderSeconds = Math.min(seconds - sliceStart, audibleUntil - sliceStart + reverb);
    const length = Math.max(1, Math.ceil(renderSeconds * sampleRate));
    const ctx = new OfflineAudioContext(2, length, sampleRate);
    const synth = createSynth(ctx);
    await synth.whenReady();
    synth.master.gain.setValueAtTime(gain, 0);
    for (const note of notes) {
      const when = note.start / speed - sliceStart;
      const audioEnd = noteAudioEnd(note);
      const duration = Math.max(0.05, (audioEnd - note.start) / speed);
      synth.playScheduled(note.midi, note.velocity || 80, when, duration, 1);
    }
    const buffer = await ctx.startRendering();
    const offset = Math.round(sliceStart * sampleRate);
    const mixL = buffer.getChannelData(0);
    const mixR = buffer.getChannelData(1);
    const count = Math.min(buffer.length, samples - offset);
    for (let i = 0; i < count; i++) {
      left[offset + i] += mixL[i];
      right[offset + i] += mixR[i];
    }
    await yieldToUi();
  }
  let peak = 0;
  for (let i = 0; i < samples; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  if (peak > 0.98) {
    const scale = 0.98 / peak;
    for (let i = 0; i < samples; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }
  return {
    sampleRate,
    length: samples,
    numberOfChannels: 2,
    getChannelData(channel) {
      return channel === 0 ? left : right;
    }
  };
}

function addChunk(muxer, kind, chunk, meta, fallbackDuration) {
  const duration = chunk.duration ?? fallbackDuration;
  if (chunk.duration != null) {
    if (kind === 'video') muxer.addVideoChunk(chunk, meta);
    else muxer.addAudioChunk(chunk, meta);
    return;
  }
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  if (kind === 'video') muxer.addVideoChunkRaw(data, chunk.type, chunk.timestamp, duration, meta);
  else muxer.addAudioChunkRaw(data, chunk.type, chunk.timestamp, duration, meta);
}

async function encodeAudio(encoder, buffer, failed, backpressure, signal, chunkFrames = 2048) {
  const rate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const chunk = chunkFrames;
  const us = 1e6 / rate;
  for (let offset = 0; offset < buffer.length; offset += chunk) {
    throwIfAborted(signal);
    failed();
    const count = Math.min(chunk, buffer.length - offset);
    const data = new Float32Array(count * 2);
    data.set(left.subarray(offset, offset + count), 0);
    data.set(right.subarray(offset, offset + count), count);
    const audio = new AudioData({
      format: 'f32-planar',
      sampleRate: rate,
      numberOfFrames: count,
      numberOfChannels: 2,
      timestamp: Math.round(offset * us),
      data
    });
    try {
      encoder.encode(audio);
    } finally {
      audio.close();
    }
    await backpressure.wait(encoder, 12, failed);
  }
}

export async function encodeSongVideo({ song, canvas, speed, volume, fps, audio = true, filename, paint, onProgress, signal, quality = 'high' }) {
  throwIfAborted(signal);
  const framesPerSecond = Number(fps) === 30 ? 30 : 60;
  const withAudio = audio !== false;
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined' || (withAudio && typeof AudioEncoder === 'undefined')) {
    throw new Error('请使用最新版 Chrome 或 Edge 导出视频');
  }
  const rate = Math.min(1.5, Math.max(0.5, speed || 1));
  const width = canvas.width - (canvas.width % 2);
  const height = canvas.height - (canvas.height % 2);
  if (width < 2 || height < 2) throw new Error('画面尺寸太小，无法导出');

  throwIfAborted(signal);
  const picked = await pickVideoEncoder({ width, height, fps: framesPerSecond, quality, canvas });
  throwIfAborted(signal);
  if (!picked) {
    throw new Error(framesPerSecond >= 60
      ? '当前环境无法初始化 1080p 60 帧的 H.264 编码器，请先改用 30 帧或关闭导出声音后重试；仍失败请换用最新版 Chrome / Edge'
      : '当前环境无法初始化 H.264 视频编码器，请关闭导出声音后重试，或换用最新版 Chrome / Edge');
  }
  const videoConfig = picked.config;
  const encoderName = picked.hardwareAcceleration === 'prefer-hardware' ? '显卡编码' : '处理器编码';
  const encodeLabel = picked.detail ? `${encoderName} · ${picked.label}（${picked.detail}）` : `${encoderName} · ${picked.label}`;
  const keyframeEvery = keyframeIntervalFrames(framesPerSecond);
  const queueLimit = quality === 'high' ? 12 : 20;
  const pickedAudio = withAudio ? await pickAudioEncoder() : null;
  throwIfAborted(signal);
  if (withAudio && !pickedAudio) {
    throw new Error('当前浏览器无法编码 MP4 音频（AAC / Opus 均不可用），请关闭导出声音后重试');
  }
  const audioConfig = pickedAudio?.config || null;
  const audioCodec = pickedAudio?.muxCodec || 'aac';
  const audioFallbackNote = audioCodec === 'opus' ? '（当前浏览器不支持 AAC，音频改用 Opus）' : '';

  const sampleRate = audioConfig?.sampleRate || 48000;
  const audioChunkFrames = audioCodec === 'opus' ? 960 : 2048;
  const audioChunkDuration = audioCodec === 'opus' ? 20000 : Math.round(1024e6 / sampleRate);
  const frameUs = Math.round(1e6 / framesPerSecond);
  const frameCount = Math.max(1, Math.round((song.duration / rate + TAIL) * framesPerSecond));
  const samples = Math.max(1, Math.round((frameCount * frameUs / 1e6) * sampleRate));
  const dt = frameUs / 1e6;

  let audioBuffer = null;
  if (withAudio) {
    onProgress?.(0.03, `正在生成声音，同时准备${encodeLabel}${audioFallbackNote}。可以先去别的窗口。`, '正在生成声音');
    await yieldToUi();
    audioBuffer = await renderSongAudio(song, {
      speed: rate,
      volume,
      sampleRate,
      samples,
      signal,
      onSlice: (ratio) => {
        const pct = Math.round(3 + ratio * 7);
        onProgress?.(pct / 100, `正在生成声音，同时准备${encodeLabel}${audioFallbackNote}。可以先去别的窗口。`, `正在生成声音 ${pct}%`);
      }
    });
  }

  throwIfAborted(signal);
  const disk = createExportDisk();
  let finished = false;
  try {
    await disk.open();
  } catch (error) {
    await disk.abort();
    throw error;
  }
  let videoEncoder = null;
  let audioEncoder = null;
  try {
  const target = new StreamTarget({
    chunked: true,
    chunkSize: 8 * 1024 * 1024,
    onData(data, position) {
      disk.write(data, position);
    }
  });
  const muxerOptions = {
    target,
    video: { codec: 'avc', width, height, frameRate: framesPerSecond },
    fastStart: {
      expectedVideoChunks: frameCount + 256,
      ...(withAudio ? { expectedAudioChunks: Math.ceil(samples / audioChunkFrames) + 64 } : {})
    },
    firstTimestampBehavior: 'offset'
  };
  if (withAudio) muxerOptions.audio = { codec: audioCodec, numberOfChannels: 2, sampleRate };
  const muxer = new Muxer(muxerOptions);

  let encoderError = null;
  const failed = () => {
    if (encoderError) throw encoderError;
  };
  const report = (error) => {
    encoderError = error instanceof Error ? error : new Error(String(error?.message || '视频编码失败'));
  };
  const videoPressure = createBackpressure();
  const audioPressure = createBackpressure();
  videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        addChunk(muxer, 'video', chunk, meta, frameUs);
      } catch (error) {
        report(error);
      }
      videoPressure.notify();
    },
    error: report
  });
  audioEncoder = withAudio ? new AudioEncoder({
    output: (chunk, meta) => {
      try {
        addChunk(muxer, 'audio', chunk, meta, audioChunkDuration);
      } catch (error) {
        report(error);
      }
      audioPressure.notify();
    },
    error: report
  }) : null;

    videoEncoder.configure(videoConfig);
    if (withAudio) {
      audioEncoder.configure(audioConfig);
      onProgress?.(0.1, `正在用${encodeLabel}渲染，并写入磁盘。可以先去别的窗口，不要关闭这个页面。`, `10% · 0:00 / ${formatTime(song.duration)}`);
      await encodeAudio(audioEncoder, audioBuffer, failed, audioPressure, signal, audioChunkFrames);
      audioBuffer = null;
      await audioEncoder.flush();
      failed();
    } else {
      onProgress?.(0.08, `正在用${encodeLabel}渲染，并写入磁盘。可以先去别的窗口，不要关闭这个页面。`, `8% · 0:00 / ${formatTime(song.duration)}`);
      await yieldToUi();
    }

    for (let i = 0; i < frameCount; i++) {
      throwIfAborted(signal);
      failed();
      if (i % 30 === 0) await yieldToUi();
      const wall = (i * frameUs) / 1e6;
      const songTime = Math.min(song.duration, wall * rate);
      const painted = paint(songTime, dt, wall);
      if (painted && typeof painted.then === 'function') await painted;
      const frame = new VideoFrame(canvas, {
        timestamp: i * frameUs,
        duration: frameUs,
        alpha: 'discard'
      });
      try {
        const encodeOptions = { keyFrame: i % keyframeEvery === 0 };
        if (picked.quantizer != null) encodeOptions.avc = { quantizer: picked.quantizer };
        videoEncoder.encode(frame, encodeOptions);
      } finally {
        frame.close();
      }
      await videoPressure.wait(videoEncoder, queueLimit, failed);
      failed();
      if (i % 120 === 0 || i === frameCount - 1) {
        const ratio = 0.12 + 0.84 * ((i + 1) / frameCount);
        const pct = Math.round(ratio * 100);
        onProgress?.(
          ratio,
          `正在用${encodeLabel}渲染，并写入磁盘。可以先去别的窗口，不要关闭这个页面。`,
          `${pct}% · ${formatTime(songTime)} / ${formatTime(song.duration)}`
        );
        await disk.drain();
        await yieldToUi();
      }
    }

    await videoEncoder.flush();
    failed();
    await disk.drain();
    onProgress?.(0.99, '正在把视频写入磁盘，下载会自动弹出。', '100%');
    await yieldToUi();
    muxer.finalize();
    await disk.drain();
    const saved = await disk.finish(filename || 'Rivulet-Piano.mp4');
    finished = true;
    return saved;
  } catch (error) {
    if (!finished) await disk.abort();
    if (error?.name === 'AbortError') throw error;
    if (encoderError) throw new Error(encoderError.message || '视频编码失败');
    throw error;
  } finally {
    closeEncoder(videoEncoder);
    closeEncoder(audioEncoder);
  }
}
