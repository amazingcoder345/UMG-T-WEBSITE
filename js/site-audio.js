"use strict";

const soundtrack = document.getElementById("soundtrackAudio");
const soundtrackToggle = document.getElementById("soundtrackToggle");
const soundtrackLabel = document.getElementById("soundtrackLabel");
const soundtrackVolume = 0.32;
const fadeDuration = 800;
const activeVideos = new Set();
let soundtrackEnabled = false;
let fadeFrame = 0;
let fadeVersion = 0;
let audioContext;
let gainNode;
let gainRampStart = 0;
let gainRampEnd = 0;
let gainRampFrom = 0;
let gainRampTo = 0;

function updateSoundtrackButton() {
  soundtrackToggle.setAttribute("aria-pressed", String(soundtrackEnabled));
  soundtrackToggle.setAttribute(
    "aria-label",
    soundtrackEnabled ? "Turn soundtrack off" : "Turn soundtrack on"
  );
  soundtrackLabel.textContent = soundtrackEnabled ? "Music on" : "Play soundtrack";
  soundtrackToggle.classList.toggle("is-on", soundtrackEnabled);
}

function fadeSoundtrackTo(target, pauseWhenSilent = false) {
  const version = ++fadeVersion;
  const durationSeconds = fadeDuration / 1000;

  if (gainNode) {
    const now = audioContext.currentTime;
    const progress = gainRampEnd > gainRampStart
      ? Math.min((now - gainRampStart) / (gainRampEnd - gainRampStart), 1)
      : 1;
    const currentGain = gainRampFrom + (gainRampTo - gainRampFrom) * progress;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(currentGain, now);
    gainNode.gain.linearRampToValueAtTime(target, now + durationSeconds);
    gainRampStart = now;
    gainRampEnd = now + durationSeconds;
    gainRampFrom = currentGain;
    gainRampTo = target;
    if (pauseWhenSilent) {
      window.setTimeout(() => {
        if (version === fadeVersion && !soundtrackEnabled) soundtrack.pause();
      }, fadeDuration + 25);
    }
    return;
  }

  window.cancelAnimationFrame(fadeFrame);
  const startVolume = soundtrack.volume;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min((now - startTime) / fadeDuration, 1);
    soundtrack.volume = startVolume + (target - startVolume) * progress;
    if (progress < 1) {
      fadeFrame = window.requestAnimationFrame(step);
    } else if (pauseWhenSilent && version === fadeVersion && !soundtrackEnabled) {
      soundtrack.pause();
    }
  }

  fadeFrame = window.requestAnimationFrame(step);
}

function refreshSoundtrackVolume() {
  if (soundtrackEnabled) {
    fadeSoundtrackTo(activeVideos.size ? 0 : soundtrackVolume);
  }
}

function setVideoPlaying(video, isPlaying) {
  if (isPlaying) {
    activeVideos.add(video);
  } else {
    activeVideos.delete(video);
  }
  refreshSoundtrackVolume();
}

async function prepareAudioOutput() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) return;

  if (!audioContext) {
    audioContext = new AudioContextConstructor();
    const source = audioContext.createMediaElementSource(soundtrack);
    gainNode = audioContext.createGain();
    gainNode.gain.value = 0;
    source.connect(gainNode);
    gainNode.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") await audioContext.resume();
}

soundtrackToggle.addEventListener("click", async () => {
  if (soundtrackEnabled) {
    soundtrackEnabled = false;
    updateSoundtrackButton();
    fadeSoundtrackTo(0, true);
    return;
  }

  soundtrackToggle.disabled = true;
  soundtrackLabel.textContent = "Starting soundtrack...";
  soundtrack.volume = 0;

  try {
    const playback = soundtrack.play();
    await prepareAudioOutput();
    if (gainNode) soundtrack.volume = 1;
    await playback;
    soundtrackEnabled = true;
    updateSoundtrackButton();
    refreshSoundtrackVolume();
  } catch (error) {
    soundtrackEnabled = false;
    updateSoundtrackButton();
    soundtrackLabel.textContent = "Soundtrack unavailable";
    console.error("Could not start the soundtrack.", error);
  } finally {
    soundtrackToggle.disabled = false;
  }
});

soundtrack.addEventListener("error", () => {
  soundtrackEnabled = false;
  updateSoundtrackButton();
  soundtrackLabel.textContent = "Soundtrack unavailable";
  console.error("The soundtrack file could not be loaded.", soundtrack.error);
});

document.querySelectorAll("video[data-audio-aware]").forEach((video) => {
  video.addEventListener("play", () => setVideoPlaying(video, true));
  video.addEventListener("pause", () => setVideoPlaying(video, false));
  video.addEventListener("ended", () => setVideoPlaying(video, false));
  video.addEventListener("error", () => setVideoPlaying(video, false));
});

function initializeYouTubePlayers() {
  document.querySelectorAll("iframe[data-audio-aware]").forEach((iframe) => {
    new window.YT.Player(iframe, {
      events: {
        onStateChange(event) {
          setVideoPlaying(
            event.target,
            event.data === window.YT.PlayerState.PLAYING ||
              event.data === window.YT.PlayerState.BUFFERING
          );
        },
        onError(event) {
          setVideoPlaying(event.target, false);
          console.error("The YouTube player reported an error.", event.data);
        }
      }
    });
  });
}

const youtubeFrames = document.querySelectorAll("iframe[data-audio-aware]");
if (youtubeFrames.length) {
  youtubeFrames.forEach((iframe) => {
    const url = new URL(iframe.src);
    url.searchParams.set("enablejsapi", "1");
    if (window.location.origin !== "null") {
      url.searchParams.set("origin", window.location.origin);
    }
    iframe.src = url.toString();
  });

  if (window.YT && window.YT.Player) {
    initializeYouTubePlayers();
  } else {
    const previousReadyHandler = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReadyHandler === "function") previousReadyHandler();
      initializeYouTubePlayers();
    };

    const youtubeApi = document.createElement("script");
    youtubeApi.src = "https://www.youtube.com/iframe_api";
    youtubeApi.onerror = () => {
      console.error("The YouTube API failed to load; soundtrack fading won't track YouTube playback.");
    };
    document.head.appendChild(youtubeApi);
  }
}
