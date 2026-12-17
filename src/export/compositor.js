const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const DOWN_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uOutSize;
uniform float uDownsample;
in vec2 vUv;
out vec4 outColor;
void main() {
  if (uDownsample < 0.5) {
    outColor = vec4(texture(uTex, vUv).rgb, 1.0);
    return;
  }
  vec2 px = 1.0 / uOutSize;
  vec3 color = texture(uTex, vUv + px * vec2(-0.25, -0.25)).rgb;
  color += texture(uTex, vUv + px * vec2(0.25, -0.25)).rgb;
  color += texture(uTex, vUv + px * vec2(-0.25, 0.25)).rgb;
  color += texture(uTex, vUv + px * vec2(0.25, 0.25)).rgb;
  outColor = vec4(color * 0.25, 1.0);
}`;

const BLUR_H_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform float uStripFrac;
uniform float uRadiusPx;
uniform vec2 uOutSize;
in vec2 vUv;
out vec4 outColor;
const int TAPS = 17;
float profile(float s) {
  float t = clamp((s - 0.12) / 0.88, 0.0, 1.0);
  return 1.0 - smoothstep(0.0, 1.0, t);
}
void main() {
  float s = 1.0 - vUv.y;
  float radius = profile(s) * uRadiusPx;
  float sceneY = (1.0 - uStripFrac) + vUv.y * uStripFrac;
  float stepX = radius / uOutSize.x;
  vec3 sum = vec3(0.0);
  float weightSum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float x = (float(i) / float(TAPS - 1)) * 2.0 - 1.0;
    float w = exp(-1.9 * x * x);
    sum += texture(uScene, vec2(vUv.x + x * stepX, sceneY)).rgb * w;
    weightSum += w;
  }
  outColor = vec4(sum / weightSum, 1.0);
}`;

const BLUR_V_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uBlur;
uniform float uRadiusPx;
uniform float uStripHeightPx;
in vec2 vUv;
out vec4 outColor;
const int TAPS = 17;
float profile(float s) {
  float t = clamp((s - 0.12) / 0.88, 0.0, 1.0);
  return 1.0 - smoothstep(0.0, 1.0, t);
}
void main() {
  float s = 1.0 - vUv.y;
  float radius = profile(s) * uRadiusPx;
  float stepY = radius / uStripHeightPx;
  vec3 sum = vec3(0.0);
  float weightSum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float x = (float(i) / float(TAPS - 1)) * 2.0 - 1.0;
    float w = exp(-1.9 * x * x);
    sum += texture(uBlur, vec2(vUv.x, vUv.y + x * stepY)).rgb * w;
    weightSum += w;
  }
  outColor = vec4(sum / weightSum, 1.0);
}`;

const FINAL_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBlur;
uniform bool uHasStrip;
uniform float uStripFrac;
uniform float uOpacity;
in vec2 vUv;
out vec4 outColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 color = texture(uScene, vUv).rgb;
  if (uHasStrip && vUv.y > 1.0 - uStripFrac) {
    float stripV = (vUv.y - (1.0 - uStripFrac)) / uStripFrac;
    float s = 1.0 - stripV;
    vec3 blurred = texture(uBlur, vec2(vUv.x, stripV)).rgb;
    float mask = (1.0 - smoothstep(0.52, 1.0, s)) * uOpacity;
    color = mix(color, blurred, clamp(mask, 0.0, 1.0));
    float tint = (1.0 - smoothstep(0.0, 1.0, s)) * 0.12 * uOpacity;
    color = mix(color, vec3(6.0, 7.0, 10.0) / 255.0, clamp(tint, 0.0, 1.0));
  }
  float noise = hash(gl_FragCoord.xy) - 0.5;
  color += vec3(noise) / 255.0;
  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

function isSoftwareRenderer(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(renderer || ''));
  } catch {
    return false;
  }
}

let webglProbe = null;

export function isWebgl2Available() {
  if (webglProbe !== null) return webglProbe;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      webglProbe = false;
      return false;
    }
    const software = isSoftwareRenderer(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    webglProbe = !software;
    return webglProbe;
  } catch {
    webglProbe = false;
    return false;
  }
}

export function createExportCompositor({ internalWidth, internalHeight, outputWidth, outputHeight }) {
  try {
    const outW = Math.max(2, Math.round(outputWidth));
    const outH = Math.max(2, Math.round(outputHeight));
    const inW = Math.max(2, Math.round(internalWidth));
    const inH = Math.max(2, Math.round(internalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false
    });
    if (!gl) return null;
    if (isSoftwareRenderer(gl)) return null;
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
    if (maxTexture && (inW > maxTexture || inH > maxTexture || outW > maxTexture || outH > maxTexture)) return null;

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('shader alloc failed');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) || 'shader compile failed';
        gl.deleteShader(shader);
        throw new Error(log);
      }
      return shader;
    };
    const makeProgram = (fragmentSource) => {
      const program = gl.createProgram();
      if (!program) throw new Error('program alloc failed');
      const vs = compile(gl.VERTEX_SHADER, VERT);
      const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(program) || 'program link failed';
        gl.deleteProgram(program);
        throw new Error(log);
      }
      const uniforms = {};
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(program, i);
        if (!info) continue;
        const name = info.name.replace(/\[0\]$/, '');
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      return { program, uniforms };
    };

    const downProgram = makeProgram(DOWN_FRAG);
    const blurHProgram = makeProgram(BLUR_H_FRAG);
    const blurVProgram = makeProgram(BLUR_V_FRAG);
    const finalProgram = makeProgram(FINAL_FRAG);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const createTexture = (width, height) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return texture;
    };
    const createTarget = (width, height) => {
      const texture = createTexture(width, height);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('framebuffer incomplete');
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex: texture, width, height };
    };
    const deleteTarget = (target) => {
      if (!target) return;
      try {
        gl.deleteFramebuffer(target.fbo);
        gl.deleteTexture(target.tex);
      } catch {
        /* ignore */
      }
    };

    const sceneTexture = createTexture(inW, inH);
    const sceneTarget = createTarget(outW, outH);
    let blurHTarget = null;
    let blurVTarget = null;
    let stripKey = '';

    const ensureStripTargets = (stripH) => {
      const key = `${outW}x${stripH}`;
      if (blurHTarget && blurVTarget && stripKey === key) return;
      deleteTarget(blurHTarget);
      deleteTarget(blurVTarget);
      const sw = Math.max(1, Math.ceil(outW / 2));
      const sh = Math.max(1, Math.ceil(stripH / 2));
      blurHTarget = createTarget(sw, sh);
      blurVTarget = createTarget(sw, sh);
      stripKey = key;
    };

    const useProgram = (entry) => {
      gl.useProgram(entry.program);
      return entry.uniforms;
    };
    const drawQuad = () => {
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const bindTexture = (unit, texture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    };

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vao);

    function composite(sceneCanvas, stripOptions = null) {
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneTarget.fbo);
      gl.viewport(0, 0, outW, outH);
      let u = useProgram(downProgram);
      bindTexture(0, sceneTexture);
      gl.uniform1i(u.uTex, 0);
      gl.uniform2f(u.uOutSize, outW, outH);
      gl.uniform1f(u.uDownsample, inW !== outW || inH !== outH ? 1 : 0);
      drawQuad();

      let hasStrip = false;
      let stripFrac = 0;
      let opacityUsed = 1;
      if (stripOptions && stripOptions.height > 0) {
        const stripH = Math.max(1, Math.min(outH, Math.round(outH * stripOptions.height)));
        const radiusPx = Math.max(0, (stripOptions.blur ?? 0) * (outW / 1280) * 1.55);
        const opacity = Math.max(0, Math.min(1, stripOptions.opacity ?? 1));
        if (radiusPx > 0.05 && opacity > 0.001) {
          ensureStripTargets(stripH);
          stripFrac = stripH / outH;
          opacityUsed = opacity;

          gl.bindFramebuffer(gl.FRAMEBUFFER, blurHTarget.fbo);
          gl.viewport(0, 0, blurHTarget.width, blurHTarget.height);
          u = useProgram(blurHProgram);
          bindTexture(0, sceneTarget.tex);
          gl.uniform1i(u.uScene, 0);
          gl.uniform1f(u.uStripFrac, stripFrac);
          gl.uniform1f(u.uRadiusPx, radiusPx);
          gl.uniform2f(u.uOutSize, outW, outH);
          drawQuad();

          gl.bindFramebuffer(gl.FRAMEBUFFER, blurVTarget.fbo);
          gl.viewport(0, 0, blurVTarget.width, blurVTarget.height);
          u = useProgram(blurVProgram);
          bindTexture(0, blurHTarget.tex);
          gl.uniform1i(u.uBlur, 0);
          gl.uniform1f(u.uRadiusPx, radiusPx);
          gl.uniform1f(u.uStripHeightPx, stripH);
          drawQuad();
          hasStrip = true;
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, outW, outH);
      u = useProgram(finalProgram);
      bindTexture(0, sceneTarget.tex);
      gl.uniform1i(u.uScene, 0);
      bindTexture(1, hasStrip ? blurVTarget.tex : sceneTarget.tex);
      gl.uniform1i(u.uBlur, 1);
      gl.uniform1i(u.uHasStrip, hasStrip ? 1 : 0);
      gl.uniform1f(u.uStripFrac, hasStrip ? stripFrac : 0);
      gl.uniform1f(u.uOpacity, opacityUsed);
      drawQuad();
      gl.flush();
    }

    function dispose() {
      try {
        deleteTarget(sceneTarget);
        deleteTarget(blurHTarget);
        deleteTarget(blurVTarget);
        gl.deleteTexture(sceneTexture);
        gl.deleteBuffer(quad);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(downProgram.program);
        gl.deleteProgram(blurHProgram.program);
        gl.deleteProgram(blurVProgram.program);
        gl.deleteProgram(finalProgram.program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        /* ignore */
      }
    }

    return {
      canvas,
      composite,
      dispose
    };
  } catch (error) {
    console.warn('无法初始化导出合成器', error);
    return null;
  }
}
