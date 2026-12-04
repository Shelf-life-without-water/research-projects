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
    row.innerHTML = '<span class="track-name"></span><input class="track-seek" type="range" min="0" max="999" value="0"><div class="toggles"><button type="button">Mute</button><button type="button">Solo</button></div>';
    row.querySelector('.track-name').textContent = name;
    const seek = row.querySelector('.track-seek');
    seek.setAttribute('aria-label', 'Seek loop from ' + name.toLowerCase() + ' track');
    seek.setAttribute('aria-valuetext', '0 seconds');
    seek.addEventListener('input', seekLoop);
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

  const positionInputs = [slider, ...container.querySelectorAll('.track-seek')];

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
    const value = Math.min(999, Math.round(current / length * 1000));
    const seconds = (Math.floor(current * 10) / 10) + ' seconds';
    container.style.setProperty('--elapsed', (100 * current / length) + '%');
    positionInputs.forEach(input => {
      input.value = value;
      input.setAttribute('aria-valuetext', seconds);
    });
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
  function seekLoop(event) {
    offset = Number(event.currentTarget.value) / 1000 * length;
    if (running) startAt(offset);
    paint();
  }
  slider.addEventListener('input', seekLoop);
  window.addEventListener('pagehide',() => {
    if (running) {offset=position(); running=false; stopSources(); refreshTransport();}
  });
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
