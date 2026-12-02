(() => {
  'use strict';
  const length = 10;
  const names = ['Drums','Bass','Guitar','Piano'];
  const files = ['drums','bass','guitar','keys'];
  const colors = ['#ed9b82','#ebc68b','#c996c4','#ada4df'];
  const mute = [false,false,false,false];
  const solo = [false,false,false,false];
  const container = document.getElementById('tracks');
  const playButton = document.getElementById('play');
  const playText = document.getElementById('play-text');
  const slider = document.getElementById('seek');
  const status = document.getElementById('audio-status');
  let context, master, gains, buffers, bufferLoad;
  let sources = [], timer = 0, origin = 0, offset = 0, running = false;

  const rows = names.map((name, i) => {
    const row = document.createElement('div');
    row.className = 'track';
    row.style.setProperty('--track', colors[i]);
    row.innerHTML = '<span class="track-name"></span><div class="wave" aria-hidden="true"><canvas></canvas><i class="cursor"></i></div><div class="toggles"><button type="button">Mute</button><button type="button">Solo</button></div>';
    row.querySelector('.track-name').textContent = name;
    row.querySelectorAll('button').forEach((button, j) => {
      button.setAttribute('aria-label', (j ? 'Solo ' : 'Mute ') + name.toLowerCase());
      button.setAttribute('aria-pressed','false');
      button.addEventListener('click', () => {
        const choices = j ? solo : mute;
        choices[i] = !choices[i];
        if (j && solo[i]) mute[i]=false;
        if (!j && mute[i]) solo[i]=false;
        syncChannelStates();
      });
    });
    container.append(row);
    return row;
  });

  function renderWaves() {
    rows.forEach((row, i) => {
      const canvas = row.querySelector('canvas');
      const {width, height} = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width*scale);
      canvas.height = Math.round(height*scale);
      const brush = canvas.getContext('2d');
      if (!brush) return;
      brush.scale(scale, scale);
      const peak = window.STEM_PEAKS[i];
      const mid = height/2;
      brush.fillStyle = colors[i];
      brush.globalAlpha = .95;
      brush.fillRect(0, mid-.4, width, .8);
      const bars = Math.max(8, Math.floor(width/2.2));
      for (let b = 0; b < bars; b++) {
        const j = Math.floor(b / bars * peak.length);
        const k = Math.min(peak.length, Math.max(j+1,Math.floor((b+1) / bars * peak.length)));
        const amplitude = Math.max(...peak.slice(j,k))/255;
        const h = Math.max(1, amplitude**.75*(height-3));
        brush.fillRect(b*width/bars, mid-h/2, Math.max(.8,width/bars*.65),h);
      }
    });
  }

  function active(i) { return !mute[i] && (!solo.some(Boolean) || solo[i]); }
  function syncChannelStates() {
    rows.forEach((row,i) => {
      const [muteButton,soloButton] = row.querySelectorAll('button');
      muteButton.setAttribute('aria-pressed', String(mute[i]));
      soloButton.setAttribute('aria-pressed', String(solo[i]));
      row.classList.toggle('muted', !active(i));
      if (context && gains) gains[i].gain.setTargetAtTime(active(i) ? 1 : 0,context.currentTime,.008);
    });
  }
  document.getElementById('reset').addEventListener('click', () => {
    mute.fill(false); solo.fill(false);
    syncChannelStates();
  });
  async function loadAudio() {
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('unsupported');
      context = new Context();
      master = context.createGain();
      master.gain.value = .65;
      master.connect(context.destination);
      gains = names.map((_,i) => {
        const gain = context.createGain();
        gain.connect(master);
        gain.gain.value = active(i) ? 1 : 0;
        return gain;
      });
    }
    if (context.state !== 'running') await context.resume();
    if (!buffers) {
      if (!bufferLoad) {
        bufferLoad = Promise.all(files.map(async file => {
          const response = await fetch('./assets/' + file + '.mp3');
          if (!response.ok) throw new Error('audio file could not be loaded');
          return context.decodeAudioData(await response.arrayBuffer());
        })).catch(error => { bufferLoad=undefined; throw error; });
      }
      buffers = await bufferLoad;
    }
  }
  function position() {
    if (!running) return offset;
    return Math.max(0, context.currentTime - origin) % length;
  }
  function stopSources() {
    sources.forEach(source => { source.stop(); source.disconnect(); });
    sources = [];
  }
  function startAt(where) {
    stopSources();
    const when = context.currentTime + .025;
    origin = when - where;
    sources = buffers.map((buffer,i) => {
      const source = context.createBufferSource();
      source.buffer = buffer; source.loop = true;
      source.loopEnd = Math.min(length,buffer.duration);
      source.connect(gains[i]);
      source.start(when,where % source.loopEnd);
      return source;
    });
  }
  function refreshTransport() {
    playButton.classList.toggle('playing',running);
    playText.textContent = running ? 'Pause' : 'Play loop';
    playButton.setAttribute('aria-label',running ? 'Pause loop' : 'Play loop');
    paint();
  }
  function paint() {
    cancelAnimationFrame(timer);
    const current = position();
    document.getElementById('clock').innerHTML = '00:'+String(Math.floor(current)).padStart(2,'0')+' <span>/ 00:10</span>';
    slider.value = String(Math.min(999,Math.floor(current/length*1000)));
    slider.setAttribute('aria-valuetext', (Math.floor(current*10)/10)+' seconds');
    rows.forEach(row => { row.querySelector('.cursor').style.left = (100*current/length)+'%'; });
    if (running) timer = requestAnimationFrame(paint);
  }
  playButton.addEventListener('click',async () => {
    status.textContent='';
    if (running) {
      offset = position(); running=false; stopSources(); refreshTransport(); return;
    }
    playButton.disabled=true; playText.textContent='Loading…';
    try {
      await loadAudio();
      startAt(offset); running=true;
    } catch (error) {
      running=false;
      status.textContent=error.message==='unsupported' ? 'This browser does not support multitrack playback.' : 'Audio could not be loaded. Check your connection and try again.';
    } finally {
      playButton.disabled=false; refreshTransport();
    }
  });
  slider.addEventListener('input',() => {
    offset = Number(slider.value)/1000*length;
    if (running) startAt(offset);
    paint();
  });
  window.addEventListener('pagehide',() => {
    if (running) {offset=position(); running=false; stopSources(); refreshTransport();}
  });
  if ('ResizeObserver' in window) new ResizeObserver(renderWaves).observe(container);
  else window.addEventListener('resize',renderWaves);
  renderWaves();

  const results = ['joint','completion'];
  results.forEach(id => {
    document.getElementById(id+'-button').addEventListener('click', () => {
      results.forEach(name => {
        const chosen = name===id;
        const button = document.getElementById(name+'-button');
        button.setAttribute('aria-pressed',String(chosen));
        button.classList.toggle('selected',chosen);
        document.getElementById(name).hidden=!chosen;
      });
    });
  });
})();
