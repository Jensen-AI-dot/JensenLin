// Both renderers sample the same vertical cylinder. Local files cannot be
// uploaded as WebGL textures in browsers that isolate file:// origins.
function createCurl(canvas) {
  const gl = location.protocol === "file:" ? null : canvas.getContext("webgl", {
    alpha: true, antialias: true, premultipliedAlpha: false
  });
  const ctx = gl ? null : canvas.getContext("2d");
  const steps = gl ? 96 : 180;
  const mesh = new Float32Array((steps + 1) * 10);
  let program;

  if (gl) {
    program = gl.createProgram();
    const attach = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    };
    attach(gl.VERTEX_SHADER, `
      attribute vec2 pos, uv;
      attribute float shade;
      varying vec2 coords;
      varying float light;
      void main() {
        gl_Position = vec4(pos,0.,1.);
        coords = uv;
        light = shade;
      }`);
    attach(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D poster;
      varying vec2 coords;
      varying float light;
      void main() {
        vec4 ink = texture2D(poster,coords);
        gl_FragColor = vec4(ink.rgb * light,ink.a);
      }`);
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [name, size, offset] of [["pos",2,0], ["uv",2,8], ["shade",1,16]]) {
      const attr = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, size, gl.FLOAT, false, 20, offset);
    }
  }

  function sheet(image, from, to, bend, orbit) {
    // The pivot is left of the poster. Size the sweep to clear both screen edges.
    const radius = innerHeight * 1.26;
    const sweep = orbit && Math.asin(Math.min(.98,
      (innerHeight * .56 + from.height / 2) / (radius - from.width / 2)));
    if (orbit?.label) {
      const label = orbit.label;
      label.style.transformOrigin = [
        from.x + from.width/2 - radius - label.offsetLeft + "px",
        from.y + from.height/2 - label.offsetTop + "px"
      ].join(" ");
    }
    let texture;
    if (gl) {
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    }
    return {
      dispose() { if (gl) gl.deleteTexture(texture); },
      draw(t, direction = 1) {
        const lerp = key => from[key] + (to[key] - from[key]) * t;
        const width = lerp("width"), height = lerp("height");
        const cx = lerp("x") + width / 2, cy = lerp("y") + height / 2;
        const wave = Math.sin(t * Math.PI);
        const pulse = orbit ? wave * wave : wave;
        const arc = bend * pulse;
        // Keep a nonzero tangent at the centre so adjacent sheets pass through smoothly.
        const rotation = orbit ? direction * sweep * t * (.6 + .4 * t ** 4) : 0;
        const cos = Math.cos(rotation), sin = Math.sin(rotation);
        const centerX = cx + radius * (cos - 1), centerY = cy + radius * sin;
        if (orbit?.label) orbit.label.style.transform = "rotate(" + rotation + "rad)";
        if (ctx) {
          ctx.save();
          ctx.translate(centerX, centerY);
          ctx.rotate(rotation);
        }
        let previous, k = 0;
        for (let i = 0; i <= steps; i++) {
          const v = i / steps, d = v - .5;
          let x, y, w, light;
          if (orbit) {
            // Roll the sheet around a horizontal cylinder. The left edge bows
            // further than the bound edge, and light falls off near the fold.
            const roll = 1.5 * pulse;
            const angle = roll * d;
            const depth = roll < .001 ? 0 : (1 - Math.cos(angle)) / roll;
            const bulge = depth * .63 - .035 * pulse;
            w = width * (1 + bulge);
            x = -width * .5 - width * bulge * .82;
            y = height * (roll < .001 ? d : Math.sin(angle) / roll) * (1 + depth * .17);
            light = .6 + .4 * Math.cos(angle) - .035 * pulse * direction * d;
          } else {
            const angle = arc * (d + .19);
            const depth = Math.abs(arc) < .001 ? 0 : (Math.cos(.19 * arc) - Math.cos(angle)) / arc;
            const scale = 1 / (1 - depth / 1.55);
            w = width * scale;
            x = -w / 2;
            y = height * (Math.abs(arc) < .001 ? d : (Math.sin(angle) - Math.sin(.19 * arc)) / arc) * scale;
            light = .57 + .43 * Math.cos(angle);
          }
          if (gl) {
            for (let u = 0; u < 2; u++) {
              const localX = x + u * w;
              mesh[k++] = (centerX + localX * cos - y * sin) * 2 / innerWidth - 1;
              mesh[k++] = 1 - (centerY + localX * sin + y * cos) * 2 / innerHeight;
              mesh[k++] = u;
              mesh[k++] = v;
              mesh[k++] = light;
            }
          } else if (previous !== undefined) {
            const slice = image.naturalHeight / steps;
            const h = y - previous + 1;
            ctx.drawImage(image, 0, (i-1)*slice, image.naturalWidth, slice, x, previous, w, h);
            ctx.fillStyle = 'rgba(0,0,0,' + (1-light) + ')';
            ctx.fillRect(x, previous, w, h);
          }
          previous = y;
        }
        if (ctx) ctx.restore();
        if (gl) {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.DYNAMIC_DRAW);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, (steps+1)*2);
        }
      }
    };
  }

  function start() {
    const density = Math.min(devicePixelRatio, 1.75);
    const width = Math.round(innerWidth * density);
    const height = Math.round(innerHeight * density);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (gl) gl.viewport(0,0,width,height);
    else ctx.setTransform(density,0,0,density,0,0);
    canvas.hidden = false;
  }

  function clear() {
    if (gl) gl.clear(gl.COLOR_BUFFER_BIT);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  }

  return { start, clear, sheet, hide() { canvas.hidden = true; } };
}

